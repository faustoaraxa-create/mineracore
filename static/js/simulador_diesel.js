document.addEventListener("DOMContentLoaded", () => {
    const portesDataEl = document.getElementById("portes-equipamentos-data");
    const portesEquipamentos = portesDataEl ? JSON.parse(portesDataEl.textContent) : {};

    const seletorPorte = document.getElementById("seletor_porte");
    const hintRegimeRpm = document.getElementById("hint-regime-rpm");
    const inputEquipamento = document.getElementById("equipamento");
    const inputPotenciaHp = document.getElementById("potencia_hp");
    const inputCapacidadeTanque = document.getElementById("capacidade_tanque");

    // Preenchimento rápido por porte de equipamento (sem cálculos)
    if (seletorPorte) {
        seletorPorte.addEventListener("change", () => {
            const chave = seletorPorte.value;
            const dados = portesEquipamentos[chave];
            if (!dados) {
                if (hintRegimeRpm) {
                    hintRegimeRpm.textContent = "Preenchimento opcional para agilizar potência (HP) e tanque.";
                }
                return;
            }

            if (inputPotenciaHp) inputPotenciaHp.value = dados.potencia_hp;
            if (inputCapacidadeTanque) inputCapacidadeTanque.value = dados.capacidade_tanque;
            if (inputEquipamento && !inputEquipamento.value.trim()) {
                inputEquipamento.value = dados.nome.split("(")[0].trim();
            }
            if (hintRegimeRpm && dados.regime_info) {
                hintRegimeRpm.textContent = dados.regime_info;
            }
        });
    }

    // Modal de Guia Técnico & Fórmulas
    const modalMetodologia = document.getElementById("modal-metodologia");
    const btnAbrirModal = document.getElementById("btn-abrir-metodologia");
    const btnFecharModal = document.getElementById("btn-fechar-metodologia");

    if (btnAbrirModal && modalMetodologia) {
        btnAbrirModal.addEventListener("click", () => {
            modalMetodologia.hidden = false;
        });
    }

    if (btnFecharModal && modalMetodologia) {
        btnFecharModal.addEventListener("click", () => {
            modalMetodologia.hidden = true;
        });
    }

    if (modalMetodologia) {
        modalMetodologia.addEventListener("click", (event) => {
            if (event.target === modalMetodologia) {
                modalMetodologia.hidden = true;
            }
        });
    }

    // Preenche data/hora atual no cabeçalho de impressão
    const atualizarDataImpressao = () => {
        const spanData = document.getElementById("print-data-emissao");
        if (spanData) {
            const agora = new Date();
            const data = agora.toLocaleDateString("pt-BR");
            const hora = agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
            spanData.textContent = `${data} às ${hora}`;
        }
    };

    window.addEventListener("beforeprint", atualizarDataImpressao);

    // Impressão / Exportar PDF A4
    const btnImprimir = document.getElementById("btn-imprimir");
    if (btnImprimir) {
        btnImprimir.addEventListener("click", () => {
            atualizarDataImpressao();
            window.print();
        });
    }

    // Confirmação antes de limpar toda a simulação
    const btnLimpar = document.getElementById("btn-limpar-frota");
    if (btnLimpar) {
        btnLimpar.addEventListener("click", (event) => {
            if (!window.confirm("Deseja remover todos os equipamentos desta simulação?")) {
                event.preventDefault();
            }
        });
    }
});