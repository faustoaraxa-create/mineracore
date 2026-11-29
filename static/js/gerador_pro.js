document.addEventListener('DOMContentLoaded', () => {
    const containerPassos = document.getElementById('containerPassos');
    const corpoTabelaRiscos = document.getElementById('corpoTabelaRiscos');
    const botaoAdicionarPasso = document.getElementById('botaoAdicionarPasso');
    const botaoAdicionarRisco = document.getElementById('botaoAdicionarRisco');
    const botaoGerarDocumento = document.getElementById('botaoGerarDocumento');
    const botaoLimparFormulario = document.getElementById('botaoLimparFormulario');
    const campoDataDocumento = document.getElementById('dataDocumento');

    if (campoDataDocumento) {
        campoDataDocumento.valueAsDate = new Date();
    }

    function ajustarAlturaTextarea(textarea) {
        textarea.style.height = 'auto';
        textarea.style.height = `${textarea.scrollHeight}px`;
    }

    function ajustarTodosTextareas() {
        document.querySelectorAll('textarea').forEach((textarea) => {
            if (textarea.value.trim() !== '') {
                ajustarAlturaTextarea(textarea);
            }
        });
    }

    function renumerarPassos() {
        const cartoesPassos = containerPassos.querySelectorAll('.cartao-passo');
        cartoesPassos.forEach((cartao, indice) => {
            const tituloPasso = cartao.querySelector('.numero-passo');
            if (tituloPasso) {
                tituloPasso.textContent = `Passo ${indice + 1}`;
            }
        });
    }

    function adicionarNovoPasso(descricaoInicial = '', pontoAtencaoInicial = '') {
        const cartaoPasso = document.createElement('div');
        cartaoPasso.className = 'cartao-passo';

        cartaoPasso.innerHTML = `
            <div class="cabecalho-passo">
                <span class="numero-passo">Passo</span>
                <button type="button" class="botao-remover nao-imprimir">Remover</button>
            </div>
            <div class="conteudo-passo">
                <div class="campos-texto-passo">
                    <div class="grupo-campo">
                        <label>Descrição da Ação (O que e como fazer):</label>
                        <textarea rows="2" autocapitalize="sentences" placeholder="Descreva a ação detalhada desta etapa...">${descricaoInicial}</textarea>
                    </div>
                    <div class="grupo-campo margem-topo">
                        <label>Ponto de Atenção / Critério de Verificação:</label>
                        <input type="text" value="${pontoAtencaoInicial}" autocapitalize="sentences" placeholder="Ex: Verificar pressão, conferir alinhamento, confirmar via rádio...">
                    </div>
                </div>
                <div class="area-imagem-passo sem-imagem">
                    <label class="nao-imprimir rotulo-imagem-passo">Foto / Ilustração (Opcional)</label>
                    <input type="file" accept="image/*" class="nao-imprimir input-imagem">
                    <img class="preview-imagem" alt="Imagem do passo">
                </div>
            </div>
        `;

        const botaoRemover = cartaoPasso.querySelector('.botao-remover');
        botaoRemover.addEventListener('click', () => {
            cartaoPasso.remove();
            renumerarPassos();
        });

        const inputImagem = cartaoPasso.querySelector('.input-imagem');
        const previewImagem = cartaoPasso.querySelector('.preview-imagem');
        const areaImagem = cartaoPasso.querySelector('.area-imagem-passo');

        inputImagem.addEventListener('change', (evento) => {
            const arquivo = evento.target.files[0];
            if (arquivo) {
                const leitor = new FileReader();
                leitor.onload = (e) => {
                    previewImagem.src = e.target.result;
                    previewImagem.style.display = 'block';
                    areaImagem.classList.remove('sem-imagem');
                };
                leitor.readAsDataURL(arquivo);
            } else {
                previewImagem.src = '';
                previewImagem.style.display = 'none';
                areaImagem.classList.add('sem-imagem');
            }
        });

        containerPassos.appendChild(cartaoPasso);
        renumerarPassos();
    }

    function adicionarLinhaRisco() {
        const linha = document.createElement('tr');
        linha.innerHTML = `
            <td><textarea rows="2" autocapitalize="sentences" placeholder="Ex: Queda de material / Ponto de prensamento..."></textarea></td>
            <td><textarea rows="2" autocapitalize="sentences" placeholder="Ex: Manter distância segura, realizar bloqueio..."></textarea></td>
            <td><textarea rows="2" autocapitalize="sentences" placeholder="Ex: Paralisar atividade imediatamente e acionar supervisão..."></textarea></td>
            <td class="celula-acao nao-imprimir">
                <button type="button" class="botao-remover">X</button>
            </td>
        `;

        const botaoRemover = linha.querySelector('.botao-remover');
        botaoRemover.addEventListener('click', () => {
            linha.remove();
        });

        corpoTabelaRiscos.appendChild(linha);
    }

    document.addEventListener('input', (evento) => {
        if (evento.target.tagName.toLowerCase() === 'textarea') {
            ajustarAlturaTextarea(evento.target);
        }
    });

    window.addEventListener('resize', ajustarTodosTextareas);

    botaoAdicionarPasso.addEventListener('click', () => adicionarNovoPasso());
    botaoAdicionarRisco.addEventListener('click', () => adicionarLinhaRisco());

    botaoGerarDocumento.addEventListener('click', () => {
        ajustarTodosTextareas();
        window.print();
    });

    botaoLimparFormulario.addEventListener('click', () => {
        if (confirm('Deseja realmente limpar todos os campos do procedimento?')) {
            document.querySelectorAll('input[type="text"], textarea').forEach((campo) => {
                campo.value = '';
                if (campo.tagName.toLowerCase() === 'textarea') {
                    campo.style.height = 'auto';
                }
            });
            const campoRevisao = document.getElementById('revisaoDocumento');
            if (campoRevisao) {
                campoRevisao.value = '00';
            }
            if (campoDataDocumento) {
                campoDataDocumento.valueAsDate = new Date();
            }
            containerPassos.innerHTML = '';
            corpoTabelaRiscos.innerHTML = '';
            adicionarNovoPasso();
            adicionarLinhaRisco();
        }
    });

    adicionarNovoPasso();
    adicionarLinhaRisco();
});