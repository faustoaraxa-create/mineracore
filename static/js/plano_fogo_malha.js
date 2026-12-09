// =============================================================================
// DESENHO DA MALHA DE PERFURAÇÃO EM PLANTA E CONTROLE DE IMPRESSÃO
// =============================================================================
document.addEventListener("DOMContentLoaded", function () {
    // 1. Configura o botão de impressão da página
    const btnImprimir = document.getElementById("btnImprimirPlano");
    if (btnImprimir) {
        btnImprimir.addEventListener("click", function () {
            window.print();
        });
    }

    // 2. Localiza o Canvas e verifica se há resultados renderizados na tela
    const canvas = document.getElementById("canvasMalhaFogo");
    if (!canvas) return;

    const ctx = canvas.getContext("2d");

    // Define a resolução interna fixa do Canvas para evitar borrões em telas Full HD / 4K
    canvas.width = 650;
    canvas.height = 360;

    // Leitura dos valores enviados pelo Python via atributos data-* do HTML
    const linhas = parseInt(canvas.dataset.linhas, 10) || 4;
    const furosPorLinha = parseInt(canvas.dataset.furos, 10) || 10;
    const afastamento = parseFloat(canvas.dataset.afastamento) || 3.0;
    const espacamento = parseFloat(canvas.dataset.espacamento) || 3.75;
    const tipoMalha = canvas.dataset.tipo || "retangular";
    const frente = canvas.dataset.frente || "";
    const bancada = canvas.dataset.bancada || "";

    // Preenche o fundo do quadro com azul-escuro
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Margens internas para acomodar legendas, rótulos de linha e a face livre
    const margemEsquerda = 65;
    const margemDireita = 45;
    const margemSuperior = 60;
    const margemInferior = 40;

    const areaUtilLargura = canvas.width - margemEsquerda - margemDireita;
    const areaUtilAltura = canvas.height - margemSuperior - margemInferior;

    // Calcula a escala automática para a malha caber perfeitamente independente da quantidade de furos
    const deslocamentoEstagiado = tipoMalha === "estagiada" ? 0.5 : 0;
    const colunasEfetivas = Math.max(1, (furosPorLinha - 1) + deslocamentoEstagiado);
    const linhasEfetivas = Math.max(1, linhas);

    const passoX = Math.min(65, areaUtilLargura / colunasEfetivas);
    const passoY = Math.min(55, areaUtilAltura / linhasEfetivas);

    // 3. Desenha a linha azul da FACE LIVRE (crista da bancada no topo)
    const yFaceLivre = margemSuperior - 22;
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(margemEsquerda - 20, yFaceLivre);
    ctx.lineTo(margemEsquerda + (colunasEfetivas * passoX) + 20, yFaceLivre);
    ctx.stroke();

    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 11px Segoe UI, sans-serif";
    ctx.fillText("FACE LIVRE (SENTIDO DA DETONAÇÃO ↑)", margemEsquerda, yFaceLivre - 8);

    // Identificação da Frente e Bancada no canto superior direito do desenho
    if (frente || bancada) {
        ctx.fillStyle = "#94a3b8";
        ctx.font = "11px Segoe UI, sans-serif";
        ctx.textAlign = "right";
        ctx.fillText(`${frente} | ${bancada}`, canvas.width - 20, yFaceLivre - 8);
        ctx.textAlign = "left";
    }

    // 4. Percorre cada linha e desenha a amarração verde e os furos em âmbar
    for (let linha = 0; linha < linhas; linha++) {
        const y = margemSuperior + (linha * passoY) + 15;

        // Na malha estagiada (pé de galinha), desloca as linhas ímpares em meio espaçamento
        const offsetX = (tipoMalha === "estagiada" && linha % 2 === 1) ? (passoX * 0.5) : 0;

        // Rótulo da fileira na lateral esquerda (L1, L2, L3...)
        ctx.fillStyle = "#94a3b8";
        ctx.font = "11px Segoe UI, sans-serif";
        ctx.fillText(`L${linha + 1}`, 22, y + 4);

        // Linha verde conectando os furos da mesma fileira (amarração/retardo)
        ctx.strokeStyle = "rgba(16, 185, 129, 0.45)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(margemEsquerda + offsetX, y);
        ctx.lineTo(margemEsquerda + offsetX + ((furosPorLinha - 1) * passoX), y);
        ctx.stroke();

        // Desenha cada furo individualmente como um círculo âmbar
        for (let furo = 0; furo < furosPorLinha; furo++) {
            const x = margemEsquerda + offsetX + (furo * passoX);

            ctx.fillStyle = "#f59e0b";
            ctx.beginPath();
            ctx.arc(x, y, 5.5, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = "#0b1120";
            ctx.lineWidth = 1.5;
            ctx.stroke();
        }
    }

    // 5. Escreve as cotas técnicas resumidas no rodapé do Canvas
    ctx.fillStyle = "#94a3b8";
    ctx.font = "12px Segoe UI, sans-serif";
    ctx.fillText(
        `Afastamento (B): ${afastamento.toFixed(2)} m   |   Espaçamento (E): ${espacamento.toFixed(2)} m   |   Total: ${linhas * furosPorLinha} furos`,
        margemEsquerda,
        canvas.height - 12
    );
});