import html
import logging
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime
from email.utils import parsedate_to_datetime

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


# Remove tags HTML e espaços duplicados da descrição bruta vinda do feed RSS
def _limpar_html(texto: str) -> str:
    sem_tags = re.sub(r"<[^>]+>", " ", html.unescape(texto or ""))
    return re.sub(r"\s+", " ", sem_tags).strip()


# Consulta o Google News RSS, extrai título, fonte, data, resumo e link, e devolve a lista formatada
def _buscar_rss_google(consulta: str, categoria_padrao: str, limite: int = 3) -> list:
    try:
        query_encoded = urllib.parse.quote(consulta)
        url_rss = f"https://news.google.com/rss/search?q={query_encoded}&hl=pt-BR&gl=BR&ceid=BR:pt-419"
        requisicao = urllib.request.Request(url_rss, headers={"User-Agent": "Mozilla/5.0"})

        with urllib.request.urlopen(requisicao, timeout=8) as resposta:
            xml_bruto = resposta.read()

        raiz = ET.fromstring(xml_bruto)
        resultados_formatados = []

        for item in raiz.findall("./channel/item"):
            titulo_bruto = (item.findtext("title") or "").strip()
            url = (item.findtext("link") or "").strip()
            if not titulo_bruto or not url.startswith("http"):
                continue

            # Separa título da matéria e nome do portal ("Título - Fonte")
            partes = titulo_bruto.rsplit(" - ", 1)
            titulo = partes[0].strip()
            fonte = partes[1].strip() if len(partes) > 1 else "Portal Mineral"

            # Limpa e limita o resumo a 150 caracteres
            resumo = _limpar_html(item.findtext("description") or "")
            if resumo.startswith(titulo):
                resumo = resumo[len(titulo):].strip(" -•")
            if len(resumo) > 150:
                resumo = resumo[:147].rsplit(" ", 1)[0] + "..."

            # Formata a data de publicação para o padrão YYYY-MM-DD
            pub_date = item.findtext("pubDate") or ""
            try:
                data_formatada = parsedate_to_datetime(pub_date).strftime("%Y-%m-%d")
            except Exception:
                data_formatada = datetime.now().strftime("%Y-%m-%d")

            resultados_formatados.append({
                "titulo": titulo,
                "resumo": resumo or "Acesse a publicação original para conferir todos os dados técnicos.",
                "fonte": fonte,
                "categoria": categoria_padrao,
                "data": data_formatada,
                "url": url,
            })

            if len(resultados_formatados) >= limite:
                break

        return resultados_formatados
    except Exception as erro:
        logger.warning("Falha ao buscar RSS (%s): %s", consulta, erro)
        return []


# Gerencia o cache de 4 horas e entrega notícias, lançamentos de equipamentos e NRs para a rota principal
def obter_dados_portal() -> dict:
    agora = time.time()
    cache_expirado = (agora - _cache_portal["timestamp"]) > TEMPO_CACHE_SEGUNDOS
    cache_vazio = not _cache_portal["noticias_mineracao"] or not _cache_portal["lancamentos_equipamentos"]

    if cache_expirado or cache_vazio:
        noticias = _buscar_rss_google("mineração OR ANM OR minério Brasil", "SETOR MINERAL", limite=3)
        lancamentos = _buscar_rss_google(
            '(Caterpillar OR Komatsu OR Epiroc OR Liebherr OR Sandvik OR Scania OR Volvo) AND (mineração OR "fora de estrada" OR escavadeira OR perfuratriz)',
            "FROTA & TECNOLOGIA",
            limite=3,
        )

        _cache_portal["noticias_mineracao"] = noticias if noticias else NOTICIAS_FALLBACK
        _cache_portal["lancamentos_equipamentos"] = lancamentos if lancamentos else EQUIPAMENTOS_FALLBACK
        _cache_portal["timestamp"] = agora

    return {
        "noticias_mineracao": _cache_portal["noticias_mineracao"],
        "lancamentos_equipamentos": _cache_portal["lancamentos_equipamentos"],
        "normas_mineracao": NORMAS_MINERACAO,
    }