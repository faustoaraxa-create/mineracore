document.addEventListener("DOMContentLoaded", function () {
    if (typeof ChartDataLabels !== "undefined") {
        Chart.register(ChartDataLabels);
    }

    const zonaDrop = document.getElementById("zonaDrop");
    const inputArquivo = document.getElementById("inputArquivoExcel");
    const painelStatusIA = document.getElementById("painelStatusIA");
    const painelConfiguracao = document.getElementById("painelConfiguracao");
    const areaDashboard = document.getElementById("areaDashboard");
    const btnRecalcular = document.getElementById("btnRecalcular");
    const btnLimparFiltros = document.getElementById("btnLimparFiltros");

    const seletores = {
        data: document.getElementById("selData"),
        equipamento: document.getElementById("selEquipamento"),
        turno: document.getElementById("selTurno"),
        material: document.getElementById("selMaterial"),
        viagens: document.getElementById("selViagens"),
        horas: document.getElementById("selHoras"),
        producao: document.getElementById("selProducao")
    };

    const inputDataInicial = document.getElementById("dataInicial");
    const inputDataFinal = document.getElementById("dataFinal");
    const filtroTurno = document.getElementById("filtroTurno");
    const filtroMaterial = document.getElementById("filtroMaterial");
    const tipoMeta = document.getElementById("tipoMeta");
    const valorMeta = document.getElementById("valorMeta");

    const modoGraficoEquip = document.getElementById("modoGraficoEquip");
    const filtroClasseTabela = document.getElementById("filtroClasseTabela");
    const buscaEquipTabela = document.getElementById("buscaEquipTabela");

    let linhasPlanilha = [];
    let resumoEquipamentosAtual = {};
    let minDataPlanilha = "";
    let maxDataPlanilha = "";

    let chartEquipamentos = null;
    let chartEvolucao = null;
    let chartTurnos = null;
    let chartMateriais = null;

    const SINONIMOS = {
        data: ["data", "date", "dt", "periodo", "dia"],
        equipamento: ["equipamento", "frota", "tag", "prefixo", "maquina", "caminhao", "escavadeira", "veiculo"],
        turno: ["turno", "turma", "shift", "letra"],
        material: ["material", "tipo de material", "produto", "destino", "litologia", "minerio"],
        viagens: ["viagens", "viagem", "ciclos", "ciclo", "qtd viagens"],
        horas: ["horas trabalhadas", "horas", "ht", "horimetro", "horas operadas", "tempo"],
        producao: ["toneladas", "tonelada", "massa", "producao", "volume", "peso", "ton"]
    };

    function normalizarTexto(texto) {
        return String(texto || "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .trim();
    }

    // Classifica qualquer marca/modelo entre Carga e Transporte (funciona para 1 ou N máquinas)
    function classificarEquipamento(nome) {
        const n = normalizarTexto(nome);

        // 1. Garante primeiro se é explicitamente caminhão/basculante/articulado (Transporte)
        const palavrasTransporte = [
            "caminhao", "basculante", "fora de estrada", "basc",
            "777", "773", "775", "785", "789", "793", "797", "740", "745", "730",
            "hd785", "hd605", "hd465", "hd1500", "hm400", "hm300",
            "a40", "a45", "a60", "r100", "eh3500", "eh4000", "t282", "t264",
            "axor", "arocs", "actros", "scania", "fmx", "fh", "vm", "constellation", "randon", "bell"
        ];
        if (palavrasTransporte.some(p => n.includes(p))) {
            return "Transporte";
        }

        // 2. Verifica equipamentos de Carga (escavadeiras e pás carregadeiras de qualquer marca)
        const palavrasCarga = [
            "escav", "pa ", "pa-", "carregadeira", "retro", "loader", "shovel",
            "395", "390", "374", "352", "349", "336", "330", "320",
            "6015", "6020", "6030", "6040", "6060",
            "950", "966", "972", "980", "988", "992", "994",
            "pc2000", "pc1250", "pc800", "pc450", "pc350", "pc200",
            "wa470", "wa500", "wa600", "wa800", "wa900", "wa1200",
            "r9100", "r9150", "r9200", "r9250", "r9350", "r9400", "r9800",
            "ec380", "ec480", "ec750", "ec950", "l150", "l180", "l220", "l350",
            "ex1200", "ex1900", "ex2600", "ex3600", "ex5600", "zx350", "zx470", "zx870"
        ];
        return palavrasCarga.some(p => n.includes(p)) ? "Carga" : "Transporte";
    }

    function extrairModeloBase(nomeEquipamento) {
        const limpo = String(nomeEquipamento || "").trim();
        const semSufixo = limpo
            .replace(/[-_/#]\s*\d+$/g, "")
            .replace(/\s+\d{1,3}$/g, "")
            .trim();
        return semSufixo || limpo;
    }

    function aplicarMascaraMilhar(input) {
        const apenasDigitos = input.value.replace(/\D/g, "");
        if (!apenasDigitos) {
            input.value = "";
            return 0;
        }
        const numero = parseInt(apenasDigitos, 10);
        input.value = numero.toLocaleString("pt-BR");
        return numero;
    }

    function obterMetaNumerica() {
        const apenasDigitos = (valorMeta && valorMeta.value ? valorMeta.value : "").replace(/\D/g, "");
        return apenasDigitos ? parseInt(apenasDigitos, 10) : 0;
    }

    function ocultarPaineis() {
        if (painelConfiguracao) painelConfiguracao.classList.add("oculto");
        if (areaDashboard) areaDashboard.classList.add("oculto");
    }

    function mostrarMensagem(texto, ehErro = false) {
        if (!painelStatusIA) return;
        painelStatusIA.innerHTML = texto;
        painelStatusIA.classList.remove("oculto");
        if (ehErro) {
            painelStatusIA.classList.add("erro-padrao");
        } else {
            painelStatusIA.classList.remove("erro-padrao");
        }
    }

    // Eventos Drag & Drop
    if (zonaDrop && inputArquivo) {
        zonaDrop.addEventListener("click", () => inputArquivo.click());
        zonaDrop.addEventListener("dragover", (e) => { e.preventDefault(); zonaDrop.classList.add("arrastando"); });
        zonaDrop.addEventListener("dragleave", () => zonaDrop.classList.remove("arrastando"));
        zonaDrop.addEventListener("drop", (e) => {
            e.preventDefault();
            zonaDrop.classList.remove("arrastando");
            if (e.dataTransfer.files.length) lerPlanilha(e.dataTransfer.files[0]);
        });
        inputArquivo.addEventListener("change", (e) => {
            if (e.target.files.length) lerPlanilha(e.target.files[0]);
            // Permite selecionar o mesmo arquivo novamente se necessário
            e.target.value = "";
        });
    }

    // Eventos de Atualização
    if (btnRecalcular) btnRecalcular.addEventListener("click", () => gerarDashboardProducao(false));
    if (inputDataInicial) inputDataInicial.addEventListener("change", () => gerarDashboardProducao(false));
    if (inputDataFinal) inputDataFinal.addEventListener("change", () => gerarDashboardProducao(false));
    if (filtroTurno) filtroTurno.addEventListener("change", () => gerarDashboardProducao(false));
    if (filtroMaterial) filtroMaterial.addEventListener("change", () => gerarDashboardProducao(false));
    if (tipoMeta) tipoMeta.addEventListener("change", () => gerarDashboardProducao(false));
    if (modoGraficoEquip) modoGraficoEquip.addEventListener("change", () => renderizarGraficoEquipamentos(resumoEquipamentosAtual));

    if (filtroClasseTabela) filtroClasseTabela.addEventListener("change", () => preencherTabelaFrota(resumoEquipamentosAtual));
    if (buscaEquipTabela) buscaEquipTabela.addEventListener("input", () => preencherTabelaFrota(resumoEquipamentosAtual));

    if (valorMeta) {
        valorMeta.addEventListener("input", () => {
            aplicarMascaraMilhar(valorMeta);
            gerarDashboardProducao(false);
        });
    }

    if (btnLimparFiltros) {
        btnLimparFiltros.addEventListener("click", () => {
            if (inputDataInicial) inputDataInicial.value = minDataPlanilha;
            if (inputDataFinal) inputDataFinal.value = maxDataPlanilha;
            if (filtroTurno) filtroTurno.value = "TODOS";
            if (filtroMaterial) filtroMaterial.value = "TODOS";
            if (filtroClasseTabela) filtroClasseTabela.value = "TODOS";
            if (buscaEquipTabela) buscaEquipTabela.value = "";
            gerarDashboardProducao(false);
        });
    }

    function lerPlanilha(arquivo) {
        if (typeof XLSX === "undefined") {
            ocultarPaineis();
            mostrarMensagem("<strong>Biblioteca Excel não carregada:</strong> Verifique sua conexão com a internet e recarregue a página (F5).", true);
            return;
        }

        const extensao = arquivo.name.split(".").pop().toLowerCase();
        if (!["xlsx", "xls", "csv"].includes(extensao)) {
            linhasPlanilha = [];
            ocultarPaineis();
            mostrarMensagem("<strong>Arquivo inválido:</strong> Importe apenas planilhas Excel (.xlsx, .xls) ou .csv.", true);
            return;
        }

        mostrarMensagem("Lendo arquivo Excel e validando padrão operacional...");
        const leitor = new FileReader();

        leitor.onload = function (e) {
            let dadosLidos = [];
            try {
                const dataBytes = new Uint8Array(e.target.result);
                const workbook = XLSX.read(dataBytes, { type: "array", cellDates: true });
                const primeiraAba = workbook.SheetNames[0];
                dadosLidos = XLSX.utils.sheet_to_json(workbook.Sheets[primeiraAba], { defval: "" });
            } catch (erroLeitura) {
                linhasPlanilha = [];
                ocultarPaineis();
                mostrarMensagem(
                    `<strong>Erro ao abrir o arquivo Excel:</strong> Verifique se a planilha não está protegida por senha ou corrompida. (${erroLeitura.message})`,
                    true
                );
                return;
            }

            if (!dadosLidos || !dadosLidos.length) {
                linhasPlanilha = [];
                ocultarPaineis();
                mostrarMensagem("<strong>Planilha vazia:</strong> Nenhum dado encontrado na primeira aba do arquivo.", true);
                return;
            }

            const colunas = Object.keys(dadosLidos[0]);
            preencherSeletores(colunas);

            const faltando = [];
            if (!seletores.producao || !seletores.producao.value) faltando.push("Produção / Toneladas");
            if (!seletores.equipamento || !seletores.equipamento.value) faltando.push("Equipamento / Frota");

            if (faltando.length > 0) {
                linhasPlanilha = [];
                ocultarPaineis();
                mostrarMensagem(
                    `<strong>Arquivo fora do padrão de Produção:</strong> Esta planilha não possui as colunas obrigatórias de <strong>${faltando.join(" e ")}</strong> na primeira linha.<br>Importe uma planilha de produção de lavra válida.`,
                    true
                );
                return;
            }

            linhasPlanilha = dadosLidos;
            popularFiltrosEDatas();
            if (painelConfiguracao) painelConfiguracao.classList.remove("oculto");
            gerarDashboardProducao(true);
        };

        leitor.onerror = function () {
            linhasPlanilha = [];
            ocultarPaineis();
            mostrarMensagem("<strong>Falha na leitura do navegador:</strong> Não foi possível ler o arquivo selecionado.", true);
        };

        leitor.readAsArrayBuffer(arquivo);
    }

    function encontrarMelhorColuna(colunas, listaSinonimos) {
        for (const sin of listaSinonimos) {
            const exata = colunas.find(col => normalizarTexto(col) === sin);
            if (exata) return exata;
        }
        for (const sin of listaSinonimos) {
            const parcial = colunas.find(col => normalizarTexto(col).includes(sin));
            if (parcial) return parcial;
        }
        return "";
    }

    function preencherSeletores(colunas) {
        Object.keys(seletores).forEach(chave => {
            const select = seletores[chave];
            if (!select) return;
            select.innerHTML = `<option value="">-- Não usar --</option>`;
            colunas.forEach(col => {
                const opt = document.createElement("option");
                opt.value = col;
                opt.textContent = col;
                select.appendChild(opt);
            });

            const detectada = encontrarMelhorColuna(colunas, SINONIMOS[chave]);
            if (detectada) select.value = detectada;
        });
    }

    function converterParaISO(valor) {
        if (!valor) return "";
        if (valor instanceof Date && !isNaN(valor)) {
            const ano = valor.getFullYear();
            const mes = String(valor.getMonth() + 1).padStart(2, "0");
            const dia = String(valor.getDate()).padStart(2, "0");
            return `${ano}-${mes}-${dia}`;
        }
        const texto = String(valor).trim();
        const matchBR = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
        if (matchBR) return `${matchBR[3]}-${matchBR[2]}-${matchBR[1]}`;
        const matchISO = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (matchISO) return `${matchISO[1]}-${matchISO[2]}-${matchISO[3]}`;
        return "";
    }

    function formatarISOparaBR(iso) {
        if (!iso || !iso.includes("-")) return iso || "Sem Data";
        const [ano, mes, dia] = iso.split("-");
        return `${dia}/${mes}/${ano}`;
    }

    function popularFiltrosEDatas() {
        const colData = seletores.data ? seletores.data.value : "";
        const colTurno = seletores.turno ? seletores.turno.value : "";
        const colMaterial = seletores.material ? seletores.material.value : "";

        minDataPlanilha = "";
        maxDataPlanilha = "";
        if (inputDataInicial) inputDataInicial.value = "";
        if (inputDataFinal) inputDataFinal.value = "";

        const datasISO = linhasPlanilha
            .map(l => colData ? converterParaISO(l[colData]) : "")
            .filter(Boolean)
            .sort();

        if (datasISO.length) {
            minDataPlanilha = datasISO[0];
            maxDataPlanilha = datasISO[datasISO.length - 1];
            if (inputDataInicial) inputDataInicial.value = minDataPlanilha;
            if (inputDataFinal) inputDataFinal.value = maxDataPlanilha;
        }

        if (filtroTurno) {
            filtroTurno.innerHTML = `<option value="TODOS">Todos os Turnos</option>`;
            if (colTurno) {
                const turnosUnicos = [...new Set(linhasPlanilha.map(l => String(l[colTurno]).trim()).filter(Boolean))].sort();
                turnosUnicos.forEach(t => {
                    filtroTurno.innerHTML += `<option value="${t}">${t}</option>`;
                });
            }
        }

        if (filtroMaterial) {
            filtroMaterial.innerHTML = `<option value="TODOS">Todos os Materiais</option>`;
            if (colMaterial) {
                const matUnicos = [...new Set(linhasPlanilha.map(l => String(l[colMaterial]).trim()).filter(Boolean))].sort();
                matUnicos.forEach(m => {
                    filtroMaterial.innerHTML += `<option value="${m}">${m}</option>`;
                });
            }
        }
    }

    function limparNumero(valor) {
        if (typeof valor === "number") return isNaN(valor) ? 0 : Math.max(0, valor);
        if (!valor) return 0;
        let texto = String(valor).trim();
        // Trata formato brasileiro (1.250,5) vs americano (1,250.5)
        if (texto.includes(",") && texto.includes(".")) {
            if (texto.lastIndexOf(",") > texto.lastIndexOf(".")) {
                texto = texto.replace(/\./g, "").replace(",", ".");
            } else {
                texto = texto.replace(/,/g, "");
            }
        } else if (texto.includes(",")) {
            texto = texto.replace(",", ".");
        }
        const limpo = texto.replace(/[^\d.-]/g, "");
        const num = parseFloat(limpo) || 0;
        return Math.max(0, num);
    }

    function gerarDashboardProducao(cargaInicial = false) {
        if (!linhasPlanilha.length) {
            ocultarPaineis();
            return;
        }

        const colData = seletores.data ? seletores.data.value : "";
        const colEquip = seletores.equipamento ? seletores.equipamento.value : "";
        const colTurno = seletores.turno ? seletores.turno.value : "";
        const colMaterial = seletores.material ? seletores.material.value : "";
        const colViagens = seletores.viagens ? seletores.viagens.value : "";
        const colHoras = seletores.horas ? seletores.horas.value : "";
        const colProd = seletores.producao ? seletores.producao.value : "";

        if (!colProd) {
            if (cargaInicial) ocultarPaineis();
            else if (areaDashboard) areaDashboard.classList.add("oculto");
            mostrarMensagem("<strong>Coluna obrigatória ausente:</strong> Selecione a coluna de <strong>Produção (Toneladas)</strong> para gerar o dashboard.", true);
            return;
        }

        const dtIni = inputDataInicial ? inputDataInicial.value : "";
        const dtFim = inputDataFinal ? inputDataFinal.value : "";
        const turnoSel = filtroTurno ? filtroTurno.value : "TODOS";
        const matSel = filtroMaterial ? filtroMaterial.value : "TODOS";

        let prodTransporte = 0;
        let horasTransporte = 0;
        let viagensTransporte = 0;

        let prodCarga = 0;
        let horasCarga = 0;

        let tonMinerio = 0;
        let tonEsteril = 0;

        const caminhoesUnicos = new Set();
        const cargaUnicos = new Set();
        const modelosTransporte = new Set();
        const modelosCarga = new Set();
        const diasUnicos = new Set();

        const resumoEquipamentos = {};
        const evolucaoDiariaMap = {};
        const porTurno = {};
        const porMaterial = {};

        linhasPlanilha.forEach(linha => {
            const dataISO = colData ? converterParaISO(linha[colData]) : "";
            if (dataISO) {
                if (dtIni && dataISO < dtIni) return;
                if (dtFim && dataISO > dtFim) return;
            }

            if (colTurno && turnoSel !== "TODOS" && String(linha[colTurno]).trim() !== turnoSel) return;
            if (colMaterial && matSel !== "TODOS" && String(linha[colMaterial]).trim() !== matSel) return;

            const prod = colProd ? limparNumero(linha[colProd]) : 0;
            const horas = colHoras ? limparNumero(linha[colHoras]) : 0;
            const viagens = colViagens ? limparNumero(linha[colViagens]) : 0;
            const equip = colEquip && linha[colEquip] ? String(linha[colEquip]).trim() : "Equipamento Único";
            const modeloBase = extrairModeloBase(equip);
            const turnoNome = colTurno && linha[colTurno] ? String(linha[colTurno]).trim() : "Turno Único";
            const material = colMaterial && linha[colMaterial] ? String(linha[colMaterial]).trim() : "Não especificado";
            const chaveDia = dataISO || "Período";

            const classe = classificarEquipamento(equip);
            diasUnicos.add(chaveDia);

            if (!resumoEquipamentos[equip]) {
                resumoEquipamentos[equip] = { modelo: modeloBase, classe, viagens: 0, horas: 0, prod: 0 };
            }
            resumoEquipamentos[equip].viagens += viagens;
            resumoEquipamentos[equip].horas += horas;
            resumoEquipamentos[equip].prod += prod;

            if (classe === "Transporte") {
                prodTransporte += prod;
                horasTransporte += horas;
                viagensTransporte += viagens;
                caminhoesUnicos.add(equip);
                modelosTransporte.add(modeloBase);

                evolucaoDiariaMap[chaveDia] = (evolucaoDiariaMap[chaveDia] || 0) + prod;
                porMaterial[material] = (porMaterial[material] || 0) + prod;

                if (!porTurno[turnoNome]) porTurno[turnoNome] = { prod: 0, horas: 0 };
                porTurno[turnoNome].prod += prod;
                porTurno[turnoNome].horas += horas;

                const matNorm = normalizarTexto(material);
                if (matNorm.includes("esteril")) {
                    tonEsteril += prod;
                } else {
                    tonMinerio += prod;
                }
            } else {
                prodCarga += prod;
                horasCarga += horas;
                cargaUnicos.add(equip);
                modelosCarga.add(modeloBase);
            }
        });

        if (prodTransporte === 0 && prodCarga === 0) {
            if (cargaInicial) {
                linhasPlanilha = [];
                ocultarPaineis();
                mostrarMensagem(
                    "<strong>Arquivo fora do padrão de Produção:</strong> Não encontramos valores numéricos válidos de tonelagem nesta planilha.",
                    true
                );
            } else {
                if (areaDashboard) areaDashboard.classList.add("oculto");
                mostrarMensagem(
                    "<strong>Nenhum registro encontrado para este filtro:</strong> Ajuste as datas, o turno ou o material selecionado e clique em <em>Atualizar Dashboard</em>.",
                    true
                );
            }
            return;
        }

        resumoEquipamentosAtual = resumoEquipamentos;

        const qtdCaminhoes = caminhoesUnicos.size;
        const qtdCarga = cargaUnicos.size;
        const qtdDias = diasUnicos.size || 1;

        mostrarMensagem(
            `Período analisado: <strong>${qtdDias} dia(s)</strong> • <strong>${qtdCaminhoes} caminhão(ões)</strong> (${modelosTransporte.size} modelo(s)) e <strong>${qtdCarga} máquina(s) de carga</strong> (${modelosCarga.size} modelo(s)).`
        );

        const prodHCaminhoes = horasTransporte > 0 ? prodTransporte / horasTransporte : 0;
        const prodHCarga = horasCarga > 0 ? prodCarga / horasCarga : 0;
        const mediaPorViagem = viagensTransporte > 0 ? prodTransporte / viagensTransporte : 0;
        const rem = tonMinerio > 0 ? (tonEsteril / tonMinerio) : 0;

        // Referência principal de produção (usa Transporte; se planilha só tiver Carga, usa Carga para não zerar meta)
        const baseProdMeta = prodTransporte > 0 ? prodTransporte : prodCarga;

        const metaDigitada = obterMetaNumerica();
        const modoMeta = tipoMeta ? tipoMeta.value : "total";
        const metaDiariaRef = modoMeta === "diaria" ? metaDigitada : (metaDigitada / qtdDias);
        const metaTotalPeriodo = modoMeta === "diaria" ? (metaDigitada * qtdDias) : metaDigitada;

        const elMetaStatus = document.getElementById("kpiMetaStatus");
        const legendaMetaGrafico = document.getElementById("legendaMetaGrafico");

        const cardSaldo = document.getElementById("cardSaldoMeta");
        const tituloSaldo = document.getElementById("tituloSaldoMeta");
        const valorSaldo = document.getElementById("kpiSaldoMeta");
        const detalheSaldo = document.getElementById("kpiDetalheSaldoMeta");

        if (cardSaldo) cardSaldo.classList.remove("saldo-positivo", "saldo-negativo", "destaque-neutro");

        if (metaTotalPeriodo > 0) {
            const pctMeta = (baseProdMeta / metaTotalPeriodo) * 100;
            const diferenca = baseProdMeta - metaTotalPeriodo;
            const classeCss = pctMeta >= 100 ? "meta-ok" : (pctMeta >= 85 ? "meta-alerta" : "meta-critica");

            if (elMetaStatus) elMetaStatus.innerHTML = `<span class="${classeCss}">${pctMeta.toFixed(1)}% atingido</span> (Meta: ${metaTotalPeriodo.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} t)`;
            if (legendaMetaGrafico) legendaMetaGrafico.textContent = `Meta Diária Ref.: ${metaDiariaRef.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} t/dia`;

            if (diferenca >= 0) {
                if (cardSaldo) cardSaldo.classList.add("saldo-positivo");
                if (tituloSaldo) tituloSaldo.textContent = "SUPERÁVIT ACIMA DA META";
                if (valorSaldo) valorSaldo.innerHTML = `<span class="meta-ok">+${diferenca.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} t</span>`;
                if (detalheSaldo) detalheSaldo.textContent = `Produção superou a meta em ${(pctMeta - 100).toFixed(1)}%`;
            } else {
                if (cardSaldo) cardSaldo.classList.add("saldo-negativo");
                if (tituloSaldo) tituloSaldo.textContent = "SALDO DEVEDOR DA META";
                if (valorSaldo) valorSaldo.innerHTML = `<span class="meta-critica">${diferenca.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} t</span>`;
                if (detalheSaldo) detalheSaldo.textContent = `Faltam ${Math.abs(diferenca).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} t para atingir o alvo`;
            }
        } else {
            if (cardSaldo) cardSaldo.classList.add("destaque-neutro");
            if (tituloSaldo) tituloSaldo.textContent = "SALDO DA META";
            if (valorSaldo) valorSaldo.textContent = "—";
            if (detalheSaldo) detalheSaldo.textContent = "Digite a meta acima para calcular";
            if (elMetaStatus) elMetaStatus.textContent = "Informe uma meta acima para acompanhar";
            if (legendaMetaGrafico) legendaMetaGrafico.textContent = "Tracejado = Meta Diária";
        }

        // Atualiza demais KPIs
        document.getElementById("kpiProdTransporte").textContent = `${prodTransporte.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} t`;
        document.getElementById("kpiQtdCaminhoes").textContent = `${qtdCaminhoes} ${qtdCaminhoes === 1 ? "caminhão" : "caminhões"}`;
        document.getElementById("kpiProdHCaminhoes").textContent = `${modelosTransporte.size} modelo(s) • ${prodHCaminhoes.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} t/h`;

        document.getElementById("kpiQtdCarga").textContent = `${qtdCarga} ${qtdCarga === 1 ? "máquina" : "máquinas"}`;
        document.getElementById("kpiProdCarga").textContent = `${prodCarga.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} t carregadas • ${prodHCarga.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} t/h`;

        document.getElementById("kpiViagens").textContent = `${viagensTransporte.toLocaleString("pt-BR")} viagens`;
        document.getElementById("kpiRemInfo").textContent = `Média: ${mediaPorViagem.toFixed(1)} t/viagem • REM: ${rem.toFixed(2)}`;

        // Turno Líder
        let turnoLider = "-";
        let maiorProdTurno = 0;
        Object.entries(porTurno).forEach(([t, d]) => {
            if (d.prod > maiorProdTurno) {
                maiorProdTurno = d.prod;
                const prodHTurno = d.horas > 0 ? d.prod / d.horas : 0;
                turnoLider = `${t} (${prodHTurno.toFixed(1)} t/h)`;
            }
        });
        const badgeTurno = document.getElementById("badgeTurnoLider");
        if (badgeTurno) badgeTurno.textContent = `Líder: ${turnoLider}`;

        if (areaDashboard) areaDashboard.classList.remove("oculto");
        preencherTabelaFrota(resumoEquipamentos);
        renderizarGraficos(resumoEquipamentos, evolucaoDiariaMap, porTurno, porMaterial, metaDiariaRef);
    }

    function preencherTabelaFrota(resumoEquipamentos) {
        const tbody = document.getElementById("corpoTabelaFrota");
        if (!tbody) return;
        tbody.innerHTML = "";

        const classeFiltro = filtroClasseTabela ? filtroClasseTabela.value : "TODOS";
        const termoBusca = buscaEquipTabela ? normalizarTexto(buscaEquipTabela.value) : "";

        const filtrados = Object.entries(resumoEquipamentos)
            .filter(([equip, dados]) => {
                if (classeFiltro !== "TODOS" && dados.classe !== classeFiltro) return false;
                if (termoBusca && !normalizarTexto(equip).includes(termoBusca) && !normalizarTexto(dados.modelo).includes(termoBusca)) return false;
                return true;
            })
            .sort((a, b) => b[1].prod - a[1].prod);

        const contador = document.getElementById("contadorTabelaFrota");
        if (contador) contador.textContent = `${filtrados.length} equipamento(s) listado(s)`;

        filtrados.forEach(([equip, dados]) => {
            const prodH = dados.horas > 0 ? dados.prod / dados.horas : 0;
            const tagClass = dados.classe === "Transporte" ? "tag-transporte" : "tag-carga";

            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td><strong>${equip}</strong></td>
                <td>${dados.modelo}</td>
                <td><span class="tag-classe ${tagClass}">${dados.classe}</span></td>
                <td>${dados.viagens.toLocaleString("pt-BR")}</td>
                <td>${dados.horas.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h</td>
                <td><strong>${dados.prod.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} t</strong></td>
                <td>${prodH.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} t/h</td>
            `;
            tbody.appendChild(tr);
        });
    }

    function renderizarGraficoEquipamentos(resumoEquipamentos) {
        const canvas = document.getElementById("graficoEquipamentos");
        if (!canvas) return;
        if (chartEquipamentos) chartEquipamentos.destroy();

        const corTexto = "#cbd5e1";
        const corGrade = "rgba(255, 255, 255, 0.06)";
        const totalEquipamentos = Object.keys(resumoEquipamentos).length;
        const modoEscolhido = modoGraficoEquip ? modoGraficoEquip.value : "AUTO";
        const usarAgrupamentoModelo = modoEscolhido === "MODELO" || (modoEscolhido === "AUTO" && totalEquipamentos > 10);

        let labels = [];
        let valores = [];
        let cores = [];

        const tituloGrafico = document.getElementById("tituloGraficoEquip");

        if (usarAgrupamentoModelo) {
            if (tituloGrafico) tituloGrafico.textContent = "Produção Agrupada por Modelo / Frota";
            const porModelo = {};

            Object.values(resumoEquipamentos).forEach(dados => {
                const chave = `${dados.modelo} (${dados.classe})`;
                if (!porModelo[chave]) {
                    porModelo[chave] = { nome: dados.modelo, classe: dados.classe, prod: 0, qtd: 0 };
                }
                porModelo[chave].prod += dados.prod;
                porModelo[chave].qtd += 1;
            });

            const listaModelos = Object.values(porModelo).sort((a, b) => b.prod - a.prod);
            labels = listaModelos.map(m => `${m.nome} (${m.qtd} un.)`);
            valores = listaModelos.map(m => Math.max(0, m.prod));
            cores = listaModelos.map(m => m.classe === "Transporte" ? "#2563eb" : "#10b981");
        } else {
            if (tituloGrafico) {
                tituloGrafico.textContent = totalEquipamentos > 15 ? "Top 15 Equipamentos por Produção" : "Produção por Equipamento";
            }
            const topLista = Object.entries(resumoEquipamentos)
                .sort((a, b) => b[1].prod - a[1].prod)
                .slice(0, 15);

            labels = topLista.map(([equip]) => equip);
            valores = topLista.map(([, d]) => Math.max(0, d.prod));
            cores = topLista.map(([, d]) => d.classe === "Transporte" ? "#2563eb" : "#10b981");
        }

        chartEquipamentos = new Chart(canvas.getContext("2d"), {
            type: "bar",
            data: {
                labels,
                datasets: [{
                    label: "Produção (t)",
                    data: valores,
                    backgroundColor: cores,
                    borderRadius: 6,
                    maxBarThickness: 64
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    datalabels: { display: false }
                },
                scales: {
                    x: { ticks: { color: corTexto }, grid: { color: corGrade } },
                    y: { beginAtZero: true, min: 0, ticks: { color: corTexto }, grid: { color: corGrade } }
                }
            }
        });
    }

    function renderizarGraficos(resumoEquipamentos, evolucaoDiariaMap, porTurno, porMaterial, metaDiariaRef) {
        renderizarGraficoEquipamentos(resumoEquipamentos);

        if (chartEvolucao) chartEvolucao.destroy();
        if (chartTurnos) chartTurnos.destroy();
        if (chartMateriais) chartMateriais.destroy();

        const corTexto = "#cbd5e1";
        const corGrade = "rgba(255, 255, 255, 0.06)";

        // 2. Gráfico de Linha: Evolução Diária vs Meta
        const canvasEvolucao = document.getElementById("graficoEvolucao");
        if (canvasEvolucao) {
            const diasOrdenadosISO = Object.keys(evolucaoDiariaMap).sort();
            const labelsDiasBR = diasOrdenadosISO.map(formatarISOparaBR);
            const valoresDias = diasOrdenadosISO.map(d => Math.max(0, evolucaoDiariaMap[d]));

            const datasetsEvolucao = [{
                label: "Transporte Realizado (t)",
                data: valoresDias,
                borderColor: "#38bdf8",
                backgroundColor: "rgba(56, 189, 248, 0.14)",
                borderWidth: 2.5,
                fill: true,
                tension: 0.3
            }];

            if (metaDiariaRef > 0) {
                datasetsEvolucao.push({
                    label: "Meta Diária Ref. (t)",
                    data: labelsDiasBR.map(() => metaDiariaRef),
                    borderColor: "#f59e0b",
                    borderDash: [6, 6],
                    borderWidth: 2,
                    pointRadius: 0,
                    fill: false
                });
            }

            chartEvolucao = new Chart(canvasEvolucao.getContext("2d"), {
                type: "line",
                data: { labels: labelsDiasBR, datasets: datasetsEvolucao },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { labels: { color: corTexto } },
                        datalabels: { display: false }
                    },
                    scales: {
                        x: { ticks: { color: corTexto }, grid: { color: corGrade } },
                        y: { beginAtZero: true, min: 0, ticks: { color: corTexto }, grid: { color: corGrade } }
                    }
                }
            });
        }

        // 3. Gráfico de Barras por Turno
        const canvasTurnos = document.getElementById("graficoTurnos");
        if (canvasTurnos) {
            const turnosOrdenados = Object.keys(porTurno).sort();
            chartTurnos = new Chart(canvasTurnos.getContext("2d"), {
                type: "bar",
                data: {
                    labels: turnosOrdenados,
                    datasets: [{
                        label: "Produção Transporte (t)",
                        data: turnosOrdenados.map(t => Math.max(0, porTurno[t].prod)),
                        backgroundColor: ["#38bdf8", "#818cf8", "#f59e0b", "#10b981"],
                        borderRadius: 6,
                        maxBarThickness: 64
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { display: false },
                        datalabels: {
                            display: true,
                            color: "#ffffff",
                            anchor: "end",
                            align: "bottom",
                            font: { weight: "bold", size: 11 },
                            formatter: (val) => `${val.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} t`
                        }
                    },
                    scales: {
                        x: { ticks: { color: corTexto }, grid: { color: corGrade } },
                        y: { beginAtZero: true, min: 0, ticks: { color: corTexto }, grid: { color: corGrade } }
                    }
                }
            });
        }

        // 4. Gráfico de Rosca: Materiais com Valores e Percentuais Dentro
        const canvasMateriais = document.getElementById("graficoMateriais");
        if (canvasMateriais) {
            const labelsMat = Object.keys(porMaterial);
            const valoresMat = Object.values(porMaterial).map(v => Math.max(0, v));
            const totalMat = valoresMat.reduce((acc, v) => acc + v, 0);

            chartMateriais = new Chart(canvasMateriais.getContext("2d"), {
                type: "doughnut",
                data: {
                    labels: labelsMat,
                    datasets: [{
                        data: valoresMat,
                        backgroundColor: ["#38bdf8", "#f59e0b", "#10b981", "#818cf8"],
                        borderColor: "#111827",
                        borderWidth: 2
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: "52%",
                    plugins: {
                        legend: {
                            position: "right",
                            labels: { color: corTexto, font: { size: 12 } }
                        },
                        datalabels: {
                            display: true,
                            color: "#0b0f19",
                            font: { weight: "bold", size: 11 },
                            textAlign: "center",
                            formatter: (valor) => {
                                if (!totalMat || valor <= 0) return "";
                                const pct = ((valor / totalMat) * 100).toFixed(1);
                                const tonK = valor >= 1000 ? `${(valor / 1000).toFixed(1)}k t` : `${valor.toFixed(0)} t`;
                                return `${tonK}\n(${pct}%)`;
                            }
                        }
                    }
                }
            });
        }
    }
});