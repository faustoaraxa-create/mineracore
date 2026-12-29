// static/js/5_porques.js
document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("form-5-porques");
    const btnGerar = document.getElementById("btn-gerar");
    const inputTipo = document.getElementById("tipo_evento");
    const inputSetor = document.getElementById("setor");
    const inputDescricao = document.getElementById("descricao");
    const contadorDesc = document.getElementById("contador-descricao");
    const btnExemplo = document.getElementById("btn-exemplo");

    const estadoVazio = document.getElementById("estado-vazio");
    const estadoCarregando = document.getElementById("estado-carregando");
    const textoCarregando = document.getElementById("carregando-status");
    const relatorioWrapper = document.getElementById("relatorio-wrapper");
    const secoesContainer = document.getElementById("secoes-container");

    const metaTipo = document.getElementById("meta-tipo");
    const metaSetor = document.getElementById("meta-setor");
    const metaNorma = document.getElementById("meta-norma");
    const printDescricao = document.getElementById("print-descricao-texto");
    const printData = document.getElementById("print-data");

    const btnCopiar = document.getElementById("btn-copiar");
    const btnEditar = document.getElementById("btn-editar");
    const btnImprimir = document.getElementById("btn-imprimir");
    const editorBox = document.getElementById("editor-box");
    const editorTextarea = document.getElementById("editor-textarea");
    const btnCancelarEdicao = document.getElementById("btn-cancelar-edicao");
    const btnAplicarEdicao = document.getElementById("btn-aplicar-edicao");

    const formSalvar = document.getElementById("form-salvar");
    const badgeSalvo = document.getElementById("badge-salvo");
    const salvarTipo = document.getElementById("salvar_tipo_evento");
    const salvarSetor = document.getElementById("salvar_setor");
    const salvarNorma = document.getElementById("salvar_norma");
    const salvarDescricao = document.getElementById("salvar_descricao");
    const salvarResultado = document.getElementById("salvar_resultado_ia");

    const dadoInicialEl = document.getElementById("resultado-ia-inicial");
    const historicoCards = document.querySelectorAll(".historico-card");

    let textoAtual = "";

    // Escapa HTML antes de aplicar negrito/código (evita injeção de script)
    function escaparHtml(texto) {
        return String(texto || "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function formatarInline(texto) {
        return escaparHtml(texto)
            .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
            .replace(/`(.+?)`/g, "<code>$1</code>");
    }

    // Divide a resposta da IA pelas 5 seções esperadas
    function dividirSecoes(textoBruto) {
        const linhas = textoBruto.replace(/\r\n/g, "\n").split("\n");
        const secoes = [];
        let atual = null;

        const mapaSecoes = [
            { tipo: "resumo", regex: /^\s*(?:#{1,4}\s*)?(?:\*\*)?(?:1\s*[.)]\s*)?resumo do evento/i },
            { tipo: "porques", regex: /^\s*(?:#{1,4}\s*)?(?:\*\*)?(?:2\s*[.)]\s*)?an[aá]lise dos 5 porqu/i },
            { tipo: "causa_raiz", regex: /^\s*(?:#{1,4}\s*)?(?:\*\*)?(?:3\s*[.)]\s*)?causa raiz/i },
            { tipo: "norma", regex: /^\s*(?:#{1,4}\s*)?(?:\*\*)?(?:4\s*[.)]\s*)?enquadramento normativo/i },
            { tipo: "acoes", regex: /^\s*(?:#{1,4}\s*)?(?:\*\*)?(?:5\s*[.)]\s*)?a[cç][oõ]es corretivas/i },
        ];

        for (const linha of linhas) {
            const limpa = linha.trim();
            let encontrou = null;

            for (const item of mapaSecoes) {
                if (item.regex.test(limpa)) {
                    encontrou = item;
                    break;
                }
            }

            if (encontrou) {
                const tituloLimpo = limpa
                    .replace(/^#{1,4}\s*/, "")
                    .replace(/\*\*/g, "")
                    .replace(/:$/, "")
                    .trim();
                atual = { tipo: encontrou.tipo, titulo: tituloLimpo, linhas: [] };
                secoes.push(atual);
            } else if (atual) {
                atual.linhas.push(linha);
            } else if (limpa) {
                atual = { tipo: "livre", titulo: "Análise da IA", linhas: [linha] };
                secoes.push(atual);
            }
        }

        return secoes;
    }

    // Agrupa os passos 1º ao 5º na cadeia visual dos 5 Porquês
    function extrairPassosPorques(linhas) {
        const passos = [];
        let atual = null;
        const regexInicio = /^\s*(?:[-*•]\s*)?(?:\*\*)?(?:\d+\s*[º°o.]\s*(?:por\s*qu[eê]|pq)|por\s*qu[eê]\s*\d+)/i;

        for (const linha of linhas) {
            const limpa = linha.trim();
            if (!limpa) continue;

            if (regexInicio.test(limpa)) {
                if (atual) passos.push(atual);
                atual = limpa.replace(/^[-*•]\s*/, "");
            } else if (atual) {
                atual += " " + limpa.replace(/^[-*•]\s*/, "");
            }
        }
        if (atual) passos.push(atual);

        return passos.length >= 2 ? passos : [];
    }

    function extrairItensLista(linhas) {
        const itens = [];
        for (const linha of linhas) {
            const limpa = linha.trim();
            if (!limpa) continue;
            if (/^([-*•]|\d+[.)])\s+/.test(limpa)) {
                itens.push(limpa.replace(/^([-*•]|\d+[.)])\s+/, ""));
            } else if (itens.length > 0) {
                itens[itens.length - 1] += " " + limpa;
            } else {
                itens.push(limpa);
            }
        }
        return itens;
    }

    function renderizarBlocoSimples(linhas) {
        const wrapper = document.createElement("div");
        wrapper.className = "secao-texto";

        let ul = null;
        for (const linha of linhas) {
            const limpa = linha.trim();
            if (!limpa) {
                ul = null;
                continue;
            }

            if (/^[-*•]\s+/.test(limpa)) {
                if (!ul) {
                    ul = document.createElement("ul");
                    ul.className = "secao-lista";
                    wrapper.appendChild(ul);
                }
                const li = document.createElement("li");
                li.innerHTML = formatarInline(limpa.replace(/^[-*•]\s+/, ""));
                ul.appendChild(li);
            } else {
                ul = null;
                const p = document.createElement("p");
                p.innerHTML = formatarInline(limpa);
                wrapper.appendChild(p);
            }
        }
        return wrapper;
    }

    // Constrói todos os cards interativos da resposta
    function renderizarRelatorio(dados) {
        textoAtual = dados.resultado_ia || "";
        if (!textoAtual.trim()) return;

        estadoVazio?.classList.add("oculto");
        estadoCarregando?.classList.add("oculto");
        relatorioWrapper?.classList.remove("oculto");
        editorBox?.classList.add("oculto");

        if (metaTipo) metaTipo.textContent = dados.tipo_evento || "—";
        if (metaSetor) metaSetor.textContent = dados.setor || "—";
        if (metaNorma) metaNorma.textContent = dados.norma || "—";
        if (printDescricao) printDescricao.textContent = dados.descricao || "—";
        if (printData) printData.textContent = dados.data || new Date().toLocaleString("pt-BR");

        // Sincroniza campos ocultos de salvamento
        if (salvarTipo) salvarTipo.value = dados.tipo_evento || "";
        if (salvarSetor) salvarSetor.value = dados.setor || "";
        if (salvarNorma) salvarNorma.value = dados.norma || "";
        if (salvarDescricao) salvarDescricao.value = dados.descricao || "";
        if (salvarResultado) salvarResultado.value = textoAtual;

        if (dados.ja_salvo) {
            formSalvar?.classList.add("oculto");
            badgeSalvo?.classList.remove("oculto");
        } else {
            formSalvar?.classList.remove("oculto");
            badgeSalvo?.classList.add("oculto");
        }

        secoesContainer.innerHTML = "";
        const secoes = dividirSecoes(textoAtual);

        if (secoes.length === 0) {
            const card = document.createElement("article");
            card.className = "secao-card";
            card.appendChild(renderizarBlocoSimples(textoAtual.split("\n")));
            secoesContainer.appendChild(card);
            return;
        }

        for (const secao of secoes) {
            const card = document.createElement("article");
            card.className = "secao-card";
            if (secao.tipo === "causa_raiz") card.classList.add("secao-causa-raiz");
            if (secao.tipo === "norma") card.classList.add("secao-norma");

            const topo = document.createElement("div");
            topo.className = "secao-topo";
            const titulo = document.createElement("h3");
            titulo.className = "secao-titulo";
            titulo.textContent = secao.titulo;
            topo.appendChild(titulo);

            if (secao.tipo === "porques") {
                card.appendChild(topo);
                const passos = extrairPassosPorques(secao.linhas);
                if (passos.length > 0) {
                    const cadeia = document.createElement("div");
                    cadeia.className = "porques-cadeia";

                    passos.forEach((textoPasso, idx) => {
                        const passo = document.createElement("div");
                        passo.className = "porque-passo";
                        if (idx === passos.length - 1) passo.classList.add("ultimo");

                        const numero = document.createElement("div");
                        numero.className = "porque-numero";
                        numero.textContent = String(idx + 1);

                        const corpo = document.createElement("div");
                        corpo.className = "porque-corpo";
                        corpo.innerHTML = formatarInline(textoPasso);

                        passo.appendChild(numero);
                        passo.appendChild(corpo);
                        passo.addEventListener("click", () => {
                            passo.classList.toggle("destacado");
                        });
                        cadeia.appendChild(passo);

                        if (idx < passos.length - 1) {
                            const seta = document.createElement("div");
                            seta.className = "porque-seta";
                            seta.textContent = "↓";
                            cadeia.appendChild(seta);
                        }
                    });
                    card.appendChild(cadeia);
                } else {
                    card.appendChild(renderizarBlocoSimples(secao.linhas));
                }
            } else if (secao.tipo === "acoes") {
                const itens = extrairItensLista(secao.linhas);
                const badge = document.createElement("span");
                badge.className = "progresso-badge";
                badge.textContent = `0/${itens.length} concluídas`;
                topo.appendChild(badge);
                card.appendChild(topo);

                if (itens.length > 0) {
                    const ul = document.createElement("ul");
                    ul.className = "checklist";

                    const atualizarProgresso = () => {
                        const marcados = ul.querySelectorAll("input:checked").length;
                        badge.textContent = `${marcados}/${itens.length} concluídas`;
                    };

                    itens.forEach((itemTexto, idx) => {
                        const li = document.createElement("li");
                        li.className = "checklist-item";
                        const label = document.createElement("label");
                        const check = document.createElement("input");
                        check.type = "checkbox";
                        check.id = `acao-check-${idx}`;
                        check.addEventListener("change", () => {
                            li.classList.toggle("concluido", check.checked);
                            atualizarProgresso();
                        });
                        const span = document.createElement("span");
                        span.innerHTML = formatarInline(itemTexto);
                        label.appendChild(check);
                        label.appendChild(span);
                        li.appendChild(label);
                        ul.appendChild(li);
                    });
                    card.appendChild(ul);
                } else {
                    card.appendChild(renderizarBlocoSimples(secao.linhas));
                }
            } else {
                card.appendChild(topo);
                card.appendChild(renderizarBlocoSimples(secao.linhas));
            }

            secoesContainer.appendChild(card);
        }
    }

    // Contador de caracteres da descrição
    const atualizarContador = () => {
        if (!inputDescricao || !contadorDesc) return;
        const qtd = inputDescricao.value.length;
        contadorDesc.textContent = `${qtd} caracteres`;
    };
    inputDescricao?.addEventListener("input", atualizarContador);
    atualizarContador();

    // Chips rápidos de preenchimento (Tipo de evento e Setor)
    document.querySelectorAll("[data-target-input]").forEach((btn) => {
        btn.addEventListener("click", () => {
            const targetId = btn.getAttribute("data-target-input");
            const target = document.getElementById(targetId);
            if (!target) return;
            target.value = btn.getAttribute("data-value") || "";
            target.focus();

            btn.parentElement?.querySelectorAll(".btn-chip").forEach((b) => b.classList.remove("ativo"));
            btn.classList.add("ativo");
        });
    });

    // Botão de exemplo prático para testar o agente rápido
    btnExemplo?.addEventListener("click", () => {
        if (inputTipo) inputTipo.value = "Quase Acidente";
        if (inputSetor) inputSetor.value = "Transporte / Pista";
        const radioNr22 = document.querySelector('input[name="norma"][value="NR-22"]');
        if (radioNr22) radioNr22.checked = true;
        if (inputDescricao) {
            inputDescricao.value =
                "Durante descida de rampa úmida no início do turno, caminhão fora de estrada apresentou deslizamento lateral próximo à leira de proteção. Operador conseguiu retomar o controle sem colisão. Pista ainda não havia recebido umectação controlada nem inspeção de condição de aderência após chuva leve.";
            atualizarContador();
        }
    });

    // Estado de carregamento ao enviar para o agente Gemini
    form?.addEventListener("submit", () => {
        if (btnGerar) {
            btnGerar.disabled = true;
            btnGerar.textContent = "Analisando com IA...";
        }
        estadoVazio?.classList.add("oculto");
        relatorioWrapper?.classList.add("oculto");
        estadoCarregando?.classList.remove("oculto");

        const etapas = [
            "Lendo os dados da ocorrência...",
            "Construindo a cadeia dos 5 Porquês...",
            "Enquadrando na NR selecionada...",
            "Montando ações corretivas e preventivas...",
        ];
        let i = 0;
        setInterval(() => {
            i = (i + 1) % etapas.length;
            if (textoCarregando) textoCarregando.textContent = etapas[i];
        }, 2200);
    });

    // Copiar relatório
    btnCopiar?.addEventListener("click", async () => {
        if (!textoAtual) return;
        try {
            await navigator.clipboard.writeText(textoAtual);
            const original = btnCopiar.textContent;
            btnCopiar.textContent = "Copiado!";
            btnCopiar.classList.add("copiado");
            setTimeout(() => {
                btnCopiar.textContent = original;
                btnCopiar.classList.remove("copiado");
            }, 1800);
        } catch {
            alert("Não foi possível copiar automaticamente. Selecione o texto pelo botão Editar.");
        }
    });

    // Editar texto antes de salvar/imprimir
    btnEditar?.addEventListener("click", () => {
        if (!editorBox || !editorTextarea) return;
        editorTextarea.value = textoAtual;
        editorBox.classList.toggle("oculto");
    });

    btnCancelarEdicao?.addEventListener("click", () => {
        editorBox?.classList.add("oculto");
    });

    btnAplicarEdicao?.addEventListener("click", () => {
        const novoTexto = editorTextarea?.value.trim() || "";
        if (!novoTexto) return;
        renderizarRelatorio({
            tipo_evento: metaTipo?.textContent || "",
            setor: metaSetor?.textContent || "",
            norma: metaNorma?.textContent || "",
            descricao: printDescricao?.textContent || "",
            resultado_ia: novoTexto,
            data: printData?.textContent || "",
            ja_salvo: false,
        });
    });

    // Imprimir / Salvar em PDF
    btnImprimir?.addEventListener("click", () => {
        window.print();
    });

    // Reabrir análise do histórico do usuário
    historicoCards.forEach((card) => {
        card.addEventListener("click", () => {
            historicoCards.forEach((c) => c.classList.remove("ativo"));
            card.classList.add("ativo");

            const dadosHist = {
                tipo_evento: card.querySelector(".hist-tipo")?.textContent || "",
                setor: card.querySelector(".hist-setor")?.textContent || "",
                norma: card.querySelector(".hist-norma")?.textContent || "",
                data: card.querySelector(".hist-data")?.textContent || "",
                descricao: card.querySelector(".hist-descricao")?.textContent || "",
                resultado_ia: card.querySelector(".hist-resultado")?.textContent || "",
                ja_salvo: true,
            };

            renderizarRelatorio(dadosHist);
            relatorioWrapper?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
    });

    // Renderiza automaticamente se o backend devolveu uma análise no POST
    if (dadoInicialEl && dadoInicialEl.value.trim()) {
        renderizarRelatorio({
            tipo_evento: metaTipo?.dataset.inicial || "",
            setor: metaSetor?.dataset.inicial || "",
            norma: metaNorma?.dataset.inicial || "",
            descricao: printDescricao?.dataset.inicial || "",
            resultado_ia: dadoInicialEl.value,
            ja_salvo: false,
        });
    }
});