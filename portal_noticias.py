import logging
import time

logger = logging.getLogger("mineracore.noticias")

# ==============================================================================
# CACHE EM MEMÓRIA (ATUALIZA A CADA 4 HORAS PARA RESPOSTA INSTANTÂNEA)
# ==============================================================================
TEMPO_CACHE_SEGUNDOS = 4 * 3600
_cache_portal = {
    "timestamp": 0.0,
    "noticias_mineracao": [],
    "lancamentos_equipamentos": [],
}

# ==============================================================================
# CONTEÚDO RESERVA COM LINKS REAIS DE PORTAIS OFICIAIS (NUNCA CAI NO DASHBOARD)
# ==============================================================================
NOTICIAS_FALLBACK = [
    {
        "titulo": "Setor mineral brasileiro acelera investimentos em transição energética e terras raras",
        "resumo": "Projetos de pesquisa e plantas piloto ganham força em Minas Gerais com foco em minerais críticos, fosfato, nióbio e tecnologias limpas.",
        "fonte": "IBRAM • Mineração",
        "categoria": "MERCADO MINERAL",
        "data": "Destaque",
        "url": "https://ibram.org.br/noticias/",
    },
    {
        "titulo": "Gestão integrada de despacho e ciclo de transporte reduz custo por tonelada na lavra",
        "resumo": "Operações a céu aberto adotam indicadores em tempo real de Match Factor, disponibilidade física e consumo específico de diesel.",
        "fonte": "Brasil Mineral",
        "categoria": "ENGENHARIA DE LAVRA",
        "data": "Destaque",
        "url": "https://www.brasilmineral.com.br/",
    },
    {
        "titulo": "Segurança em desmonte de rochas e controle de vibração em bancadas próximas a áreas urbanas",
        "resumo": "Dimensionamento preciso de razão de carga, tampão e tempos de retardo eleva a fragmentação e reduz ultralançamentos.",
        "fonte": "Notícias de Mineração",
        "categoria": "DESMONTE & GEOTECNIA",
        "data": "Destaque",
        "url": "https://www.noticiasdemineracao.com/",
    },
]

EQUIPAMENTOS_FALLBACK = [
    {
        "titulo": "Caminhões fora-de-estrada autônomos e híbridos avançam nas minas de grande porte",
        "resumo": "Novas gerações de caminhões rígidos combinam propulsão diesel-elétrica, telemetria embarcada e sistemas anticolisão.",
        "fonte": "Caterpillar Mining",
        "categoria": "TRANSPORTE PESADO",
        "data": "Inovação",
        "url": "https://www.cat.com/pt_BR/by-industry/mining.html",
    },
    {
        "titulo": "Escavadeiras hidráulicas de alta capacidade ganham sistemas de pesagem dinâmica na caçamba",
        "resumo": "Sensores embarcados evitam sobrecarga nos caminhões e otimizam o número de passes por ciclo de carregamento.",
        "fonte": "Komatsu Mining",
        "categoria": "CARGA & ESCAVAÇÃO",
        "data": "Inovação",
        "url": "https://www.komatsu.com/en/industries/mining/",
    },
    {
        "titulo": "Perfuratrizes rotativas com navegação GPS de alta precisão elevam a acurácia da malha",
        "resumo": "Controle automático de profundidade e inclinação reduz subfuração excessiva e melhora o perfil da praça.",
        "fonte": "Epiroc Surface",
        "categoria": "PERFURAÇÃO",
        "data": "Inovação",
        "url": "https://www.epiroc.com/pt-br/products/drill-rigs",
    },
]

# ==============================================================================
# GUIA ESTRUTURADO DAS NORMAS REGULAMENTADORAS APLICADAS À MINERAÇÃO
# ==============================================================================
NORMAS_MINERACAO = [
    {
        "codigo": "NR 22",
        "titulo": "Segurança e Saúde Ocupacional na Mineração",
        "descricao": "Norma matriz do setor mineral: regula estabilidade de taludes e bancadas, circulação de equipamentos móveis, sinalização de vias, plano de fogo, iluminação e PGR na mineração.",
        "destaque": "Obrigatória na lavra",
        "url": "https://www.gov.br/trabalho-e-emprego/pt-br/acesso-a-informacao/participacao-social/conselhos-e-orgaos-colegiados/comissao-tripartite-partitaria-permanente/normas-regulamentadora/normas-regulamentadoras-vigentes/norma-regulamentadora-no-22-nr-22",
    },
    {
        "codigo": "NR 11",
        "titulo": "Transporte, Movimentação e Manuseio de Materiais",
        "descricao": "Estabelece requisitos de segurança para operação de pás carregadeiras, caminhões, empilhadeiras, correias transportadoras e inspeção periódica de cabos e dispositivos.",
        "destaque": "Carga e transporte",
        "url": "https://www.gov.br/trabalho-e-emprego/pt-br/acesso-a-informacao/participacao-social/conselhos-e-orgaos-colegiados/comissao-tripartite-partitaria-permanente/normas-regulamentadora/normas-regulamentadoras-vigentes/norma-regulamentadora-no-11-nr-11",
    },
    {
        "codigo": "NR 12",
        "titulo": "Segurança no Trabalho em Máquinas e Equipamentos",
        "descricao": "Define proteções físicas em partes móveis (britadores, peneiras e correias), dispositivos de parada de emergência, bloqueio LOTO e capacitação formal de operadores.",
        "destaque": "Britagem e usina",
        "url": "https://www.gov.br/trabalho-e-emprego/pt-br/acesso-a-informacao/participacao-social/conselhos-e-orgaos-colegiados/comissao-tripartite-partitaria-permanente/normas-regulamentadora/normas-regulamentadoras-vigentes/norma-regulamentadora-no-12-nr-12",
    },
    {
        "codigo": "NR 01 & NR 06",
        "titulo": "Gerenciamento de Riscos (GRO/PGR) e EPIs",
        "descricao": "Integra o inventário de perigos operacionais, análise preliminar de risco (APR), procedimentos operacionais padrão (PRO/POP) e uso adequado de equipamentos de proteção.",
        "destaque": "Gestão preventiva",
        "url": "https://www.gov.br/trabalho-e-emprego/pt-br/acesso-a-informacao/participacao-social/conselhos-e-orgaos-colegiados/comissao-tripartite-partitaria-permanente/normas-regulamentadora/normas-regulamentadoras-vigentes/norma-regulamentadora-no-1-nr-1",
    },
]


def _buscar_no_duckduckgo(consulta: str, categoria_padrao: str, limite: int = 3) -> list:
    """
    Busca notícias reais na internet via duckduckgo-search.
    Tenta primeiro o endpoint de notícias; se vier vazio, tenta a busca web geral.
    """
    try:
        from duckduckgo_search import DDGS

        resultados_formatados = []
        with DDGS() as ddgs:
            brutos = list(ddgs.news(consulta, region="br-pt", safesearch="moderate", max_results=limite) or [])

            # Segunda tentativa na busca web caso o feed de notícias esteja restrito
            if not brutos:
                brutos = list(ddgs.text(f"{consulta} notícias", region="br-pt", max_results=limite) or [])

            for item in brutos:
                titulo = (item.get("title") or "").strip()
                url = (item.get("url") or item.get("href") or "").strip()
                if not titulo or not url.startswith("http"):
                    continue

                resumo = (item.get("body") or "").strip()
                if len(resumo) > 150:
                    resumo = resumo[:147].rsplit(" ", 1)[0] + "..."

                resultados_formatados.append({
                    "titulo": titulo,
                    "resumo": resumo or "Acesse a publicação original para conferir todos os dados técnicos.",
                    "fonte": (item.get("source") or "Portal Mineral").strip(),
                    "categoria": categoria_padrao,
                    "data": (item.get("date") or "Recente")[:10],
                    "url": url,
                })
        return resultados_formatados[:limite]
    except Exception as erro:
        logger.warning("Falha ao buscar notícias (%s): %s", consulta, erro)
        return []


def obter_dados_portal() -> dict:
    """Retorna notícias, lançamentos de equipamentos e normas técnicas com cache de 4h."""
    agora = time.time()
    cache_expirado = (agora - _cache_portal["timestamp"]) > TEMPO_CACHE_SEGUNDOS

    if cache_expirado or not _cache_portal["noticias_mineracao"]:
        noticias = _buscar_no_duckduckgo("mineração Brasil lavra minério", "SETOR MINERAL", limite=3)
        lancamentos = _buscar_no_duckduckgo("equipamentos mineração caminhão fora de estrada escavadeira", "FROTA & TECNOLOGIA", limite=3)

        _cache_portal["noticias_mineracao"] = noticias if noticias else NOTICIAS_FALLBACK
        _cache_portal["lancamentos_equipamentos"] = lancamentos if lancamentos else EQUIPAMENTOS_FALLBACK
        _cache_portal["timestamp"] = agora

    return {
        "noticias_mineracao": _cache_portal["noticias_mineracao"],
        "lancamentos_equipamentos": _cache_portal["lancamentos_equipamentos"],
        "normas_mineracao": NORMAS_MINERACAO,
    }