/* ==========================================================================
   DASHBOARD JS - MINERACORE
   Filtros por Categoria, Busca Rápida e Personalização por Arrastar e Soltar
   ========================================================================== */

document.addEventListener("DOMContentLoaded", () => {
    const gridModulos = document.getElementById("gridModulos");
    const botoesFiltro = document.querySelectorAll(".btn-filtro");
    const campoBusca = document.getElementById("campoBuscaModulo");
    const mensagemVazia = document.getElementById("mensagemNenhumModulo");
    const btnResetarOrdem = document.getElementById("btnResetarOrdem");

    const CHAVE_STORAGE_ORDEM = "mineracore_dashboard_ordem_v1";
    let categoriaAtiva = "todos";
    let cardArrastado = null;

    // Salva a ordem padrão inicial antes de aplicar a ordem personalizada
    const ordemPadrao = Array.from(gridModulos.querySelectorAll(".card-modulo")).map(
        (card) => card.dataset.id
    );

    // --------------------------------------------------------------------------
    // 1. RESTAURAR ORDEM PERSONALIZADA DO USUÁRIO (LOCALSTORAGE)
    // --------------------------------------------------------------------------
    function carregarOrdemSalva() {
        try {
            const salvo = localStorage.getItem(CHAVE_STORAGE_ORDEM);
            if (!salvo) return;

            const listaIds = JSON.parse(salvo);
            if (!Array.isArray(listaIds)) return;

            listaIds.forEach((id) => {
                const card = gridModulos.querySelector(`.card-modulo[data-id="${id}"]`);
                if (card) {
                    gridModulos.appendChild(card);
                }
            });
        } catch (erro) {
            console.warn("Não foi possível carregar a ordem personalizada:", erro);
        }
    }

    function salvarOrdemAtual() {
        try {
            const ordemAtual = Array.from(gridModulos.querySelectorAll(".card-modulo")).map(
                (card) => card.dataset.id
            );
            localStorage.setItem(CHAVE_STORAGE_ORDEM, JSON.stringify(ordemAtual));
        } catch (erro) {
            console.warn("Não foi possível salvar a ordem personalizada:", erro);
        }
    }

    if (btnResetarOrdem) {
        btnResetarOrdem.addEventListener("click", () => {
            localStorage.removeItem(CHAVE_STORAGE_ORDEM);
            ordemPadrao.forEach((id) => {
                const card = gridModulos.querySelector(`.card-modulo[data-id="${id}"]`);
                if (card) {
                    gridModulos.appendChild(card);
                }
            });
            aplicarFiltros();
        });
    }

    // --------------------------------------------------------------------------
    // 2. SISTEMA DE ARRASTAR E SOLTAR (DRAG & DROP)
    // --------------------------------------------------------------------------
    function inicializarDragAndDrop() {
        const cards = gridModulos.querySelectorAll(".card-modulo");

        cards.forEach((card) => {
            card.addEventListener("dragstart", (evento) => {
                cardArrastado = card;
                card.classList.add("arrastando");
                evento.dataTransfer.effectAllowed = "move";
                evento.dataTransfer.setData("text/plain", card.dataset.id || "");
            });

            card.addEventListener("dragend", () => {
                card.classList.remove("arrastando");
                gridModulos.querySelectorAll(".card-modulo").forEach((c) => {
                    c.classList.remove("alvo-soltar");
                });
                cardArrastado = null;
                salvarOrdemAtual();
            });

            card.addEventListener("dragover", (evento) => {
                evento.preventDefault();
                evento.dataTransfer.dropEffect = "move";
                if (card !== cardArrastado) {
                    card.classList.add("alvo-soltar");
                }
            });

            card.addEventListener("dragleave", () => {
                card.classList.remove("alvo-soltar");
            });

            card.addEventListener("drop", (evento) => {
                evento.preventDefault();
                card.classList.remove("alvo-soltar");

                if (!cardArrastado || cardArrastado === card) return;

                const todosCards = Array.from(gridModulos.querySelectorAll(".card-modulo"));
                const indiceOrigem = todosCards.indexOf(cardArrastado);
                const indiceDestino = todosCards.indexOf(card);

                if (indiceOrigem < indiceDestino) {
                    gridModulos.insertBefore(cardArrastado, card.nextSibling);
                } else {
                    gridModulos.insertBefore(cardArrastado, card);
                }

                salvarOrdemAtual();
            });
        });
    }

    // --------------------------------------------------------------------------
    // 3. FILTROS POR CATEGORIA E BUSCA RÁPIDA
    // --------------------------------------------------------------------------
    function normalizarTexto(texto) {
        return (texto || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "");
    }

    function aplicarFiltros() {
        const termo = normalizarTexto(campoBusca ? campoBusca.value.trim() : "");
        const cards = gridModulos.querySelectorAll(".card-modulo");
        let visiveis = 0;

        cards.forEach((card) => {
            const categoriaCard = card.dataset.categoria || "";
            const textoCard = normalizarTexto(
                `${card.innerText} ${card.dataset.palavras || ""}`
            );

            const bateCategoria =
                categoriaAtiva === "todos" || categoriaCard === categoriaAtiva;
            const bateBusca = !termo || textoCard.includes(termo);

            if (bateCategoria && bateBusca) {
                card.style.display = "flex";
                visiveis++;
            } else {
                card.style.display = "none";
            }
        });

        if (mensagemVazia) {
            mensagemVazia.style.display = visiveis === 0 ? "block" : "none";
        }
    }

    botoesFiltro.forEach((botao) => {
        botao.addEventListener("click", () => {
            botoesFiltro.forEach((b) => b.classList.remove("ativo"));
            botao.classList.add("ativo");
            categoriaAtiva = botao.dataset.categoria || "todos";
            aplicarFiltros();
        });
    });

    if (campoBusca) {
        campoBusca.addEventListener("input", aplicarFiltros);
    }

    // Inicialização
    carregarOrdemSalva();
    inicializarDragAndDrop();
    aplicarFiltros();
});