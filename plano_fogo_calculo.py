from flask import Blueprint, render_template, request, session
from utils import parse_float, parse_int, formata_numero

# Criação do Blueprint para isolar as rotas de detonação no MineraCore
detonacao_bp = Blueprint('detonacao', __name__)


# ==============================================================================
# LÓGICA MATEMÁTICA DE ENGENHARIA DE DESMONTE DE ROCHAS (PLANO DE FOGO)
# ==============================================================================
def calcular_plano_fogo(
    diametro_furo_polegadas,
    altura_bancada_metros,
    quantidade_linhas,
    furos_por_linha,
    densidade_rocha_ton_m3,
    densidade_explosivo_g_cm3,
    afastamento_metros=None,
    espacamento_metros=None
):
    # 1. Conversão de unidades do diâmetro de perfuração (polegadas -> mm -> metros)
    diametro_furo_milimetros = diametro_furo_polegadas * 25.4
    diametro_furo_metros = diametro_furo_milimetros / 1000.0

    # 2. Dimensionamento automático da malha caso o usuário deixe os campos em branco (None)
    # Regra prática de campo: Afastamento ≈ 0,85 * Diâmetro (pol) | Espaçamento ≈ 1,25 * Afastamento
    if afastamento_metros is None or afastamento_metros <= 0:
        afastamento_metros = diametro_furo_polegadas * 0.85

    if espacamento_metros is None or espacamento_metros <= 0:
        espacamento_metros = afastamento_metros * 1.25

    # 3. Geometria vertical do furo (evita repé no piso e ultralançamento no topo)
    subfuracao_metros = afastamento_metros * 0.30
    profundidade_total_metros = altura_bancada_metros + subfuracao_metros
    tampao_metros = afastamento_metros * 0.70

    # O espaço útil para preenchimento com explosivo é a profundidade descontando o tampão
    coluna_carga_metros = max(0.0, profundidade_total_metros - tampao_metros)

    # 4. Quantidade de furos, volume in situ e tonelagem desmontada
    quantidade_total_furos = quantidade_linhas * furos_por_linha
    volume_por_furo_m3 = afastamento_metros * espacamento_metros * altura_bancada_metros
    volume_total_m3 = volume_por_furo_m3 * quantidade_total_furos
    tonelagem_total = volume_total_m3 * densidade_rocha_ton_m3

    # 5. Consumo de explosivo
    # Densidade linear (kg/m): constante 0.507 converte diâmetro em polegadas e g/cm³ para kg/m
    densidade_linear_kg_m = 0.507 * (diametro_furo_polegadas ** 2) * densidade_explosivo_g_cm3
    carga_por_furo_kg = densidade_linear_kg_m * coluna_carga_metros
    carga_total_kg = carga_por_furo_kg * quantidade_total_furos

    # 6. Indicadores de eficiência do desmonte (Razão de Carga / Powder Factor)
    razao_carga_kg_m3 = (carga_total_kg / volume_total_m3) if volume_total_m3 > 0 else 0.0
    razao_carga_g_ton = ((carga_total_kg * 1000.0) / tonelagem_total) if tonelagem_total > 0 else 0.0

    # Retorna os valores puros (sem arredondamento) para serem formatados na rota HTTP
    return {
        'diametro_furo_milimetros': diametro_furo_milimetros,
        'diametro_furo_metros': diametro_furo_metros,
        'afastamento_metros': afastamento_metros,
        'espacamento_metros': espacamento_metros,
        'subfuracao_metros': subfuracao_metros,
        'profundidade_total_metros': profundidade_total_metros,
        'tampao_metros': tampao_metros,
        'coluna_carga_metros': coluna_carga_metros,
        'quantidade_total_furos': quantidade_total_furos,
        'volume_por_furo_m3': volume_por_furo_m3,
        'volume_total_m3': volume_total_m3,
        'tonelagem_total': tonelagem_total,
        'densidade_linear_kg_m': densidade_linear_kg_m,
        'carga_por_furo_kg': carga_por_furo_kg,
        'carga_total_kg': carga_total_kg,
        'razao_carga_kg_m3': razao_carga_kg_m3,
        'razao_carga_g_ton': razao_carga_g_ton
    }


# ==============================================================================
# ROTA HTTP PARA PROCESSAR O FORMULÁRIO DE PLANO DE FOGO
# ==============================================================================
@detonacao_bp.route('/detonacao', methods=['GET', 'POST'])
def detonacao():
    # Integração com o módulo de geometria da bancada (/lavra) via sessão do Flask
    dados_banco = session.get('dados_banco', {})
    altura_padrao = dados_banco.get('altura_bancada_raw', 10.0)
    densidade_rocha_padrao = dados_banco.get('densidade_in_situ_raw', 2.65)

    if request.method == 'POST':
        # Captura dos dados de identificação operacional (Frente e Bancada)
        frente_trabalho = request.form.get('frente_trabalho', '').strip()[:100] or 'Não informada'
        bancada = request.form.get('bancada', '').strip()[:100] or 'Não informada'

        # Captura das seleções de texto do formulário
        tipo_malha = request.form.get('tipo_malha', 'retangular')
        tipo_explosivo = request.form.get('tipo_explosivo', 'emulsao')

        # Validação e conversão segura dos campos numéricos usando os helpers do utils.py
        diametro_furo_polegadas = parse_float(request.form.get('diametro_furo_polegadas'), padrao=3.5, minimo=1.0)
        altura_bancada_metros = parse_float(request.form.get('altura_bancada_metros'), padrao=altura_padrao, minimo=1.0)
        quantidade_linhas = parse_int(request.form.get('quantidade_linhas'), padrao=4, minimo=1)
        furos_por_linha = parse_int(request.form.get('furos_por_linha'), padrao=10, minimo=1)
        densidade_rocha_ton_m3 = parse_float(request.form.get('densidade_rocha_ton_m3'), padrao=densidade_rocha_padrao, minimo=0.5)
        densidade_explosivo_g_cm3 = parse_float(request.form.get('densidade_explosivo_g_cm3'), padrao=1.15, minimo=0.5)

        # Campos opcionais: guarda o texto bruto digitado para manter o input limpo na tela
        afastamento_input_str = request.form.get('afastamento_metros', '').strip()
        espacamento_input_str = request.form.get('espacamento_metros', '').strip()

        afastamento_digitado = parse_float(afastamento_input_str, padrao=0.0, minimo=0.0)
        espacamento_digitado = parse_float(espacamento_input_str, padrao=0.0, minimo=0.0)

        afastamento_metros = afastamento_digitado if afastamento_digitado > 0 else None
        espacamento_metros = espacamento_digitado if espacamento_digitado > 0 else None

        # Dicionários de tradução para exibição amigável nos cards e relatórios
        labels_malha = {
            'retangular': 'Malha Retangular / Quadrada',
            'estagiada': 'Malha Estagiada (Pé de Galinha)'
        }

        labels_explosivo = {
            'anfo': 'ANFO Granulado',
            'emulsao': 'Emulsão Bombeada',
            'heavy_anfo': 'Heavy ANFO (Blenda)'
        }

        # Executa o motor de cálculo puro
        resultado = calcular_plano_fogo(
            diametro_furo_polegadas=diametro_furo_polegadas,
            altura_bancada_metros=altura_bancada_metros,
            quantidade_linhas=quantidade_linhas,
            furos_por_linha=furos_por_linha,
            densidade_rocha_ton_m3=densidade_rocha_ton_m3,
            densidade_explosivo_g_cm3=densidade_explosivo_g_cm3,
            afastamento_metros=afastamento_metros,
            espacamento_metros=espacamento_metros
        )

        # Monta o pacote completo: valores formatados para o HTML e valores _raw para o Canvas/Sessão
        dados_detonacao = {
            'frente_trabalho': frente_trabalho,
            'bancada': bancada,
            'frente_trabalho_input': request.form.get('frente_trabalho', '').strip(),
            'bancada_input': request.form.get('bancada', '').strip(),
            'afastamento_input': afastamento_input_str,
            'espacamento_input': espacamento_input_str,
            'tipo_malha': tipo_malha,
            'tipo_malha_label': labels_malha.get(tipo_malha, tipo_malha),
            'tipo_explosivo': tipo_explosivo,
            'tipo_explosivo_label': labels_explosivo.get(tipo_explosivo, tipo_explosivo),
            'diametro_furo_polegadas': diametro_furo_polegadas,
            'diametro_furo_milimetros_formatado': formata_numero(resultado['diametro_furo_milimetros']),
            'altura_bancada_metros': altura_bancada_metros,
            'quantidade_linhas': quantidade_linhas,
            'furos_por_linha': furos_por_linha,
            'densidade_rocha_ton_m3': densidade_rocha_ton_m3,
            'densidade_explosivo_g_cm3': densidade_explosivo_g_cm3,

            # KPIs formatados no padrão brasileiro (vírgula decimal, ponto de milhar)
            'afastamento_formatado': formata_numero(resultado['afastamento_metros']),
            'espacamento_formatado': formata_numero(resultado['espacamento_metros']),
            'subfuracao_formatada': formata_numero(resultado['subfuracao_metros']),
            'profundidade_total_formatada': formata_numero(resultado['profundidade_total_metros']),
            'tampao_formatado': formata_numero(resultado['tampao_metros']),
            'coluna_carga_formatada': formata_numero(resultado['coluna_carga_metros']),
            'quantidade_total_furos': resultado['quantidade_total_furos'],
            'volume_por_furo_formatado': formata_numero(resultado['volume_por_furo_m3']),
            'volume_total_formatado': formata_numero(resultado['volume_total_m3']),
            'tonelagem_total_formatada': formata_numero(resultado['tonelagem_total']),
            'densidade_linear_formatada': formata_numero(resultado['densidade_linear_kg_m']),
            'carga_por_furo_formatada': formata_numero(resultado['carga_por_furo_kg']),
            'carga_total_formatada': formata_numero(resultado['carga_total_kg']),
            'razao_carga_kg_m3_formatada': formata_numero(resultado['razao_carga_kg_m3']),
            'razao_carga_g_ton_formatada': formata_numero(resultado['razao_carga_g_ton']),

            # Valores numéricos puros (_raw) para o JavaScript desenhar a malha no <canvas>
            'afastamento_raw': resultado['afastamento_metros'],
            'espacamento_raw': resultado['espacamento_metros'],
            'volume_total_raw': resultado['volume_total_m3'],
            'tonelagem_total_raw': resultado['tonelagem_total'],
            'carga_total_raw': resultado['carga_total_kg']
        }

        # Salva na sessão para que outros módulos (ou relatórios) possam aproveitar os dados
        session['dados_detonacao'] = dados_detonacao
        return render_template('plano_fogo.html', dados=dados_detonacao)

    # Primeiro acesso à página (GET): renderiza o formulário limpo (ou pré-preenchido via dados_banco)
    return render_template('plano_fogo.html', dados=None, dados_banco=dados_banco)