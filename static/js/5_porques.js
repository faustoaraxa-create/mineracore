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
    let secoesAtuais = [];
    let dadosContexto = {};

    const REGEX_PASSO_PORQUE =
        /^\s*(?:[-*•]\s*)?(?:\*\*)?(?:\d+\s*[º°o.)]\s*(?:\*\*)?(?:por\s*qu[eê]|pq)|por\s*qu[eê]\s*\d+)/i;

    // Escapa HTML antes de aplicar negrito/itálico/código (evita injeção de script)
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
            .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "<em>$1</em>")
            .replace(/`(.+?)`/g, "<code>$1</code>")
            .replace(/\n/g, "<br>");
    }

    // Remove marcações Markdown ao abrir o texto na edição rápida
    function limparMarkdown(texto) {
        return String(texto || "")
            .replace(/\*\*(.+?)\*\*/g, "$1")
            .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "$1")
            .replace(/`(.+?)`/g, "$1")
            .trim();
    }

    function removerLinhasVaziasExtremos(linhas) {
        const copia = [...linhas];
        while (copia.length && !copia[0].trim()) copia.shift();
        while (copia.length && !copia[copia.length - 1].trim()) copia.pop();
        return copia;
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
            if (/^-{3,}$/.test(limpa)) continue;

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

        for (const linha of linhas) {
            const limpa = linha.trim();
            if (!limpa) continue;

            if (REGEX_PASSO_PORQUE.test(limpa)) {
                if (atual) passos.push(atual);
                atual = limpa.replace(/^[-*•]\s*/, "");
            } else if (atual) {
                atual += "\n" + limpa.replace(/^[-*•]\s*/, "");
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

    // Reconstrói o texto completo mantendo todas as edições sincronizadas
    function reconstruirTexto() {
        const blocos = [];

        for (const secao of secoesAtuais) {
            if (secao.tipo === "porques" && secao.passos && secao.passos.length > 0) {
                const passosFormatados = secao.passos.map((textoPasso, idx) => {
                    const limpo = textoPasso.trim();
                    return REGEX_PASSO_PORQUE.test(limpo)
                        ? limpo
                        : `${idx + 1}º Porquê: ${limpo}`;
                });
                blocos.push(`${secao.titulo}\n${passosFormatados.join("\n")}`);
            } else if (secao.tipo === "acoes") {
                const linhasAcoes = (secao.itens || []).map((item) => `- ${item.trim()}`);
                blocos.push(`${secao.titulo}\n${linhasAcoes.join("\n")}`);
            } else if (secao.tipo === "livre") {
                blocos.push(removerLinhasVaziasExtremos(secao.linhas).join("\n"));
            } else {
                blocos.push(
                    `${secao.titulo}\n${removerLinhasVaziasExtremos(secao.linhas).join("\n")}`
                );
            }
        }

        return blocos.filter(Boolean).join("\n\n").trim();
    }

    function sincronizarTextoAtual() {
        textoAtual = reconstruirTexto();
        if (salvarResultado) salvarResultado.value = textoAtual;

        // Se estava carregado do histórico, libera para salvar a versão editada
        formSalvar?.classList.remove("oculto");
        badgeSalvo?.classList.add("oculto");
    }

    function criarBotaoMini(texto, classe, aoClicar) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `${classe} no-print`;
        btn.textContent = texto;
        btn.addEventListener("click", (evento) => {
            evento.stopPropagation();
            aoClicar();
        });
        return btn;
    }

    function criarEditorInline(valorInicial, placeholder, aoSalvar, aoCancelar) {
        const box = document.createElement("div");
        box.className = "inline-editor no-print";
        box.addEventListener("click", (evento) => evento.stopPropagation());

        const textarea = document.createElement("textarea");
        textarea.value = valorInicial;
        textarea.placeholder = placeholder || "Digite o texto revisado...";

        const botoes = document.createElement("div");
        botoes.className = "inline-editor-botoes";

        const btnCancelar = criarBotaoMini("Cancelar", "btn-mini-cancelar", aoCancelar);
        const btnSalvar = criarBotaoMini("Salvar", "btn-mini-salvar", () => {
            const valor = textarea.value.trim();
            if (!valor) return;
            aoSalvar(valor);
        });

        textarea.addEventListener("keydown", (evento) => {
            if (evento.key === "Escape") {
                evento.preventDefault();
                aoCancelar();
            } else if ((evento.ctrlKey || evento.metaKey) && evento.key === "Enter") {
                evento.preventDefault();
                btnSalvar.click();
            }
        });

        botoes.appendChild(btnCancelar);
        botoes.appendChild(btnSalvar);
        box.appendChild(textarea);
        box.appendChild(botoes);

        requestAnimationFrame(() => {
            textarea.focus();
            textarea.setSelectionRange(textarea.value.length, textarea.value.length);
        });

        return box;
    }

    function renderizarBlocoSimples(linhas) {
        const wrapper = document.createElement("div");
        wrapper.className = "secao-texto";

        let ul = null;
        for (const linha of removerLinhasVaziasExtremos(linhas)) {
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

    // Card de texto simples com edição direta (Resumo, Causa Raiz, Norma, Livre)
    function preencherCardTexto(card, secao) {
        card.innerHTML = "";

        const topo = document.createElement("div");
        topo.className = "secao-topo";

        const titulo = document.createElement("h3");
        titulo.className = "secao-titulo";
        titulo.textContent = secao.titulo;

        const btnEditarSecao = criarBotaoMini("Editar", "btn-mini-editar", () => {
            const textoLimpo = limparMarkdown(removerLinhasVaziasExtremos(secao.linhas).join("\n"));
            const areaAtual = card.querySelector(".secao-texto");
            if (!areaAtual) return;

            btnEditarSecao.classList.add("oculto");
            const editor = criarEditorInline(
                textoLimpo,
                "Revise o texto desta seção...",
                (novoTexto) => {
                    secao.linhas = novoTexto.split("\n");
                    sincronizarTextoAtual();
                    preencherCardTexto(card, secao);
                },
                () => preencherCardTexto(card, secao)
            );
            areaAtual.replaceWith(editor);
        });

        topo.appendChild(titulo);
        topo.appendChild(btnEditarSecao);
        card.appendChild(topo);
        card.appendChild(renderizarBlocoSimples(secao.linhas));
    }

    // Cadeia visual dos 5 Porquês com edição por passo
    function preencherCardPorques(card, secao) {
        card.innerHTML = "";

        const topo = document.createElement("div");
        topo.className = "secao-topo";
        const titulo = document.createElement("h3");
        titulo.className = "secao-titulo";
        titulo.textContent = secao.titulo;
        topo.appendChild(titulo);
        card.appendChild(topo);

        if (!secao.passos || secao.passos.length === 0) {
            preencherCardTexto(card, secao);
            return;
        }

        if (!Array.isArray(secao.destacados)) {
            secao.destacados = secao.passos.map(() => false);
        }

        const cadeia = document.createElement("div");
        cadeia.className = "porques-cadeia";

        secao.passos.forEach((textoPasso, idx) => {
            const passo = document.createElement("div");
            passo.className = "porque-passo";
            if (idx === secao.passos.length - 1) passo.classList.add("ultimo");
            if (secao.destacados[idx]) passo.classList.add("destacado");

            const numero = document.createElement("div");
            numero.className = "porque-numero";
            numero.textContent = String(idx + 1);

            const corpo = document.createElement("div");
            corpo.className = "porque-corpo";
            corpo.innerHTML = formatarInline(textoPasso);

            const btnEditarPasso = criarBotaoMini("Editar", "btn-mini-editar", () => {
                btnEditarPasso.classList.add("oculto");
                const editor = criarEditorInline(
                    limparMarkdown(textoPasso),
                    "Reescreva este passo dos 5 Porquês...",
                    (novoTexto) => {
                        secao.passos[idx] = novoTexto;
                        sincronizarTextoAtual();
                        preencherCardPorques(card, secao);
                    },
                    () => preencherCardPorques(card, secao)
                );
                corpo.replaceWith(editor);
            });

            passo.appendChild(numero);
            passo.appendChild(corpo);
            passo.appendChild(btnEditarPasso);
            passo.addEventListener("click", () => {
                secao.destacados[idx] = !secao.destacados[idx];
                passo.classList.toggle("destacado", secao.destacados[idx]);
            });
            cadeia.appendChild(passo);

            if (idx < secao.passos.length - 1) {
                const seta = document.createElement("div");
                seta.className = "porque-seta";
                seta.textContent = "↓";
                cadeia.appendChild(seta);
            }
        });

        card.appendChild(cadeia);
    }

    // Checklist interativo de ações corretivas com editar, remover e adicionar
    function preencherCardAcoes(card, secao) {
        card.innerHTML = "";

        if (!Array.isArray(secao.itens)) secao.itens = [];
        if (!Array.isArray(secao.marcados)) {
            secao.marcados = secao.itens.map(() => false);
        }

        const topo = document.createElement("div");
        topo.className = "secao-topo";

        const titulo = document.createElement("h3");
        titulo.className = "secao-titulo";
        titulo.textContent = secao.titulo;

        const badge = document.createElement("span");
        badge.className = "progresso-badge";

        const atualizarProgresso = () => {
            const marcados = secao.marcados.filter(Boolean).length;
            badge.textContent = `${marcados}/${secao.itens.length} concluídas`;
        };
        atualizarProgresso();

        topo.appendChild(titulo);
        topo.appendChild(badge);
        card.appendChild(topo);

        if (secao.itens.length > 0) {
            const ul = document.createElement("ul");
            ul.className = "checklist";

            secao.itens.forEach((itemTexto, idx) => {
                const li = document.createElement("li");
                li.className = "checklist-item";
                if (secao.marcados[idx]) li.classList.add("concluido");

                const linha = document.createElement("div");
                linha.className = "checklist-row";

                const label = document.createElement("label");
                label.className = "checklist-label";

                const check = document.createElement("input");
                check.type = "checkbox";
                check.id = `acao-check-${idx}`;
                check.checked = Boolean(secao.marcados[idx]);
                check.addEventListener("change", () => {
                    secao.marcados[idx] = check.checked;
                    li.classList.toggle("concluido", check.checked);
                    atualizarProgresso();
                });

                const span = document.createElement("span");
                span.innerHTML = formatarInline(itemTexto);

                label.appendChild(check);
                label.appendChild(span);

                const acoesItem = document.createElement("div");
                acoesItem.className = "item-botoes no-print";

                const btnEditarItem = criarBotaoMini("Editar", "btn-mini-editar", () => {
                    const editor = criarEditorInline(
                        limparMarkdown(itemTexto),
                        "Ajuste esta ação corretiva...",
                        (novoTexto) => {
                            secao.itens[idx] = novoTexto;
                            sincronizarTextoAtual();
                            preencherCardAcoes(card, secao);
                        },
                        () => preencherCardAcoes(card, secao)
                    );
                    linha.replaceWith(editor);
                });

                const btnRemoverItem = criarBotaoMini("Remover", "btn-mini-remover", () => {
                    secao.itens.splice(idx, 1);
                    secao.marcados.splice(idx, 1);
                    sincronizarTextoAtual();
                    preencherCardAcoes(card, secao);
                });

                acoesItem.appendChild(btnEditarItem);
                acoesItem.appendChild(btnRemoverItem);

                linha.appendChild(label);
                linha.appendChild(acoesItem);
                li.appendChild(linha);
                ul.appendChild(li);
            });

            card.appendChild(ul);
        } else {
            const aviso = document.createElement("p");
            aviso.className = "card-subtitulo";
            aviso.textContent = "Nenhuma ação listada. Use o botão abaixo para adicionar.";
            card.appendChild(aviso);
        }

        const btnAdicionar = criarBotaoMini("+ Adicionar ação", "btn-add-acao", () => {
            btnAdicionar.classList.add("oculto");
            const editor = criarEditorInline(
                "",
                "Descreva a nova ação corretiva ou preventiva...",
                (novaAcao) => {
                    secao.itens.push(novaAcao);
                    secao.marcados.push(false);
                    sincronizarTextoAtual();
                    preencherCardAcoes(card, secao);
                },
                () => preencherCardAcoes(card, secao)
            );
            card.appendChild(editor);
        });

        card.appendChild(btnAdicionar);
    }

    function criarCardSecao(secao) {
        const card = document.createElement("article");
        card.className = "secao-card";
        if (secao.tipo === "causa_raiz") card.classList.add("secao-causa-raiz");
        if (secao.tipo === "norma") card.classList.add("secao-norma");

        if (secao.tipo === "porques") {
            secao.passos = extrairPassosPorques(secao.linhas);
            preencherCardPorques(card, secao);
        } else if (secao.tipo === "acoes") {
            secao.itens = extrairItensLista(secao.linhas);
            preencherCardAcoes(card, secao);
        } else {
            preencherCardTexto(card, secao);
        }

        return card;
    }

    // Constrói todos os cards interativos da resposta
    function renderizarRelatorio(dados) {
        textoAtual = dados.resultado_ia || "";
        if (!textoAtual.trim()) return;

        dadosContexto = {
            tipo_evento: dados.tipo_evento || "",
            setor: dados.setor || "",
            norma: dados.norma || "",
            descricao: dados.descricao || "",
            data: dados.data || new Date().toLocaleString("pt-BR"),
        };

        estadoVazio?.classList.add("oculto");
        estadoCarregando?.classList.add("oculto");
        relatorioWrapper?.classList.remove("oculto");
        editorBox?.classList.add("oculto");

        if (metaTipo) metaTipo.textContent = dadosContexto.tipo_evento || "—";
        if (metaSetor) metaSetor.textContent = dadosContexto.setor || "—";
        if (metaNorma) metaNorma.textContent = dadosContexto.norma || "—";
        if (printDescricao) printDescricao.textContent = dadosContexto.descricao || "—";
        if (printData) printData.textContent = dadosContexto.data;

        if (salvarTipo) salvarTipo.value = dadosContexto.tipo_evento;
        if (salvarSetor) salvarSetor.value = dadosContexto.setor;
        if (salvarNorma) salvarNorma.value = dadosContexto.norma;
        if (salvarDescricao) salvarDescricao.value = dadosContexto.descricao;
        if (salvarResultado) salvarResultado.value = textoAtual;

        if (dados.ja_salvo) {
            formSalvar?.classList.add("oculto");
            badgeSalvo?.classList.remove("oculto");
        } else {
            formSalvar?.classList.remove("oculto");
            badgeSalvo?.classList.add("oculto");
        }

        secoesContainer.innerHTML = "";
        secoesAtuais = dividirSecoes(textoAtual);

        if (secoesAtuais.length === 0) {
            secoesAtuais = [
                { tipo: "livre", titulo: "Análise da IA", linhas: textoAtual.split("\n") },
            ];
        }

        for (const secao of secoesAtuais) {
            secoesContainer.appendChild(criarCardSecao(secao));
        }
    }

    // Contador de caracteres da descrição
    const atualizarContador = () => {
        if (!inputDescricao || !contadorDesc) return;
        contadorDesc.textContent = `${inputDescricao.value.length} caracteres`;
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

    // Copiar relatório (já com todas as edições aplicadas)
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
            alert("Não foi possível copiar automaticamente. Selecione o texto pelo botão Editar texto.");
        }
    });

    // Edição completa (texto bruto) pelo botão do topo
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
            ...dadosContexto,
            resultado_ia: novoTexto,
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

            renderizarRelatorio({
                tipo_evento: card.querySelector(".hist-tipo")?.textContent || "",
                setor: card.querySelector(".hist-setor")?.textContent || "",
                norma: card.querySelector(".hist-norma")?.textContent || "",
                data: card.querySelector(".hist-data")?.textContent || "",
                descricao: card.querySelector(".hist-descricao")?.textContent || "",
                resultado_ia: card.querySelector(".hist-resultado")?.textContent || "",
                ja_salvo: true,
            });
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