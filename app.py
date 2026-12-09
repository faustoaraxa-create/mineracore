import logging
import os
from dotenv import load_dotenv
from flask import Flask, redirect, render_template, session, url_for
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from flask_wtf.csrf import CSRFProtect

# ==============================================================================
# IMPORTAÇÃO DOS MÓDULOS OPERACIONAIS (BLUEPRINTS)
# ==============================================================================
from calculos_banco_lavra import lavra_bp
from calculos_operacao_carga import operacao_bp
from calculos_transporte_caminhoes import caminhoes_bp
from planejamento_mensal import planejamento_mensal_app
from dimensionamento_frota import frota_bp
from rotas_maquinas import maquinas_bp
from calculadora_diesel import diesel_bp
from calculadora_britagem import britagem_bp
from central_analises import analises_bp
from plano_fogo_calculo import detonacao_bp  # Módulo de Plano de Fogo e Desmonte

# Carrega as variáveis de ambiente do arquivo .env (como SECRET_KEY e chaves de API)
load_dotenv()

# ==============================================================================
# CONFIGURAÇÃO DE LOGS E AUDITORIA DO SISTEMA
# ==============================================================================
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("mineracore")

# Importação segura do Gerador de PRO (opcional)
try:
    from gerador_pro import gerador_pro_bp
except ImportError as erro_importacao:
    gerador_pro_bp = None
    logger.warning("Módulo gerador_pro não carregado: %s", erro_importacao)

# Importação segura do Portal de Notícias, Equipamentos e Normas NRs
try:
    from portal_noticias import obter_dados_portal
except ImportError as erro_portal:
    obter_dados_portal = None
    logger.warning("Módulo portal_noticias não carregado: %s", erro_portal)

# ==============================================================================
# INICIALIZAÇÃO GLOBAL DE SEGURANÇA E CONTROLE DE TRÁFEGO
# ==============================================================================
# Proteção contra ataques CSRF em todos os formulários POST
csrf = CSRFProtect()

# Limitador de requisições por IP para evitar sobrecarga ou abuso das rotas
limiter = Limiter(
    key_func=get_remote_address,
    default_limits=["200 per hour", "60 per minute"],
    storage_uri="memory://",
)

# Lista centralizada de chaves salvas na sessão durante o fluxo de simulação.
# Todas essas chaves são limpas automaticamente quando o usuário volta ao dashboard.
CHAVES_SESSAO_SIMULACAO = (
    "dados_banco",
    "dados_carga",
    "dados_transporte",
    "dados_planejamento",
    "plano_frota",
    "dados_diesel",
    "resultado_diesel",
    "dados_detonacao",  # Dados do cálculo de Plano de Fogo
)


# ==============================================================================
# FÁBRICA DA APLICAÇÃO FLASK (APPLICATION FACTORY)
# ==============================================================================
def create_app() -> Flask:
    app = Flask(__name__)

    # Verifica se o ambiente atual é produção (Zenifra/Render) ou desenvolvimento local
    is_prod = os.environ.get("FLASK_ENV") == "production"
    secret_key = os.environ.get("SECRET_KEY")

    if is_prod and not secret_key:
        logger.warning("SECRET_KEY não definida em produção; gerando chave temporária.")

    app.secret_key = secret_key or os.urandom(32)

    # Configurações de segurança para cookies de sessão e tamanho máximo de envio
    app.config.update(
        SESSION_COOKIE_HTTPONLY=True,   # Impede acesso ao cookie via JavaScript malicioso
        SESSION_COOKIE_SECURE=is_prod,  # Exige HTTPS quando estiver em produção
        SESSION_COOKIE_SAMESITE="Lax",  # Protege contra envio cruzado de cookies
        MAX_CONTENT_LENGTH=1 * 1024 * 1024,  # Limite máximo de 1 MB por requisição
    )

    # Vincula as extensões de segurança à instância do Flask
    csrf.init_app(app)
    limiter.init_app(app)

    # Registro centralizado de todos os módulos operacionais do MineraCore
    blueprints = [
        lavra_bp,
        operacao_bp,
        caminhoes_bp,
        planejamento_mensal_app,
        frota_bp,
        maquinas_bp,
        diesel_bp,
        britagem_bp,
        analises_bp,
        detonacao_bp,
    ]

    if gerador_pro_bp is not None:
        blueprints.append(gerador_pro_bp)
        logger.info("Blueprint gerador_pro registrado em /gerador-pro.")

    for bp in blueprints:
        app.register_blueprint(bp)

    # Isenta rotas de API JSON (requisições assíncronas via fetch/JS) da verificação CSRF
    csrf.exempt(maquinas_bp)
    csrf.exempt(analises_bp)

    # ---------------------------------------------------------
    # Middlewares de Cabeçalho HTTP (Cache e Proteção do Navegador)
    # ---------------------------------------------------------
    @app.after_request
    def aplicar_cabecalhos_resposta(response):
        # Garante que o navegador sempre busque os dados mais recentes da simulação
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
        # Proteções contra MIME-sniffing e incorporação indevida em iframes externos
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
        return response

    # ---------------------------------------------------------
    # Rotas Principais e Controle de Sessão
    # ---------------------------------------------------------
    @app.route("/")
    def home():
        # Carrega notícias da mineração, lançamentos de equipamentos e NRs (cache de 4h)
        if obter_dados_portal is not None:
            dados_portal = obter_dados_portal()
        else:
            dados_portal = {
                "noticias_mineracao": [],
                "lancamentos_equipamentos": [],
                "normas_mineracao": [],
            }
        return render_template("index.html", **dados_portal)

    @app.route("/dashboard")
    def dashboard():
        return render_template("dashboard.html")

    @app.route("/voltar_dashboard")
    def voltar_dashboard():
        # Remove todas as variáveis da simulação atual antes de retornar ao painel
        for chave in CHAVES_SESSAO_SIMULACAO:
            session.pop(chave, None)
        return redirect(url_for("dashboard"))

    # ---------------------------------------------------------
    # Rotas de Indexação para Motores de Busca (SEO)
    # ---------------------------------------------------------
    @app.route("/robots.txt")
    @limiter.exempt
    def robots():
        conteudo = (
            "User-agent: *\n"
            "Allow: /\n"
            "Sitemap: https://mineracore.com.br/sitemap.xml"
        )
        return conteudo, 200, {"Content-Type": "text/plain"}

    @app.route("/sitemap.xml")
    @limiter.exempt
    def sitemap():
        url_gerador_pro = (
            "\n    <url><loc>https://mineracore.com.br/gerador-pro</loc><priority>0.8</priority></url>"
            if gerador_pro_bp is not None
            else ""
        )
        xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <url><loc>https://mineracore.com.br/</loc><priority>1.0</priority></url>
    <url><loc>https://mineracore.com.br/dashboard</loc><priority>0.8</priority></url>
    <url><loc>https://mineracore.com.br/central-analises</loc><priority>0.8</priority></url>
    <url><loc>https://mineracore.com.br/detonacao</loc><priority>0.8</priority></url>{url_gerador_pro}
</urlset>"""
        return xml, 200, {"Content-Type": "application/xml"}

    # ---------------------------------------------------------
    # Tratamento Padronizado de Erros (Fallback Seguro)
    # ---------------------------------------------------------
    @app.errorhandler(404)
    def pagina_nao_encontrada(_erro):
        # Redireciona qualquer rota inexistente de volta para o painel principal
        return redirect(url_for("dashboard"))

    return app


app = create_app()

if __name__ == "__main__":
    is_prod = os.environ.get("FLASK_ENV") == "production"
    app.run(debug=not is_prod)