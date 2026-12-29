import logging
import os
from dotenv import load_dotenv
from flask import Flask, redirect, render_template, session, url_for
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from flask_login import LoginManager
from flask_wtf.csrf import CSRFProtect

# Carrega as variáveis do .env antes de importar os módulos do projeto
load_dotenv()

# ==============================================================================
# CONFIGURAÇÃO DE LOGS E AUDITORIA DO SISTEMA
# ==============================================================================
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("mineracore")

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
from plano_fogo_calculo import detonacao_bp
from banco import db, Usuario
from auth import auth_bp
from agente_5_porques import porques_bp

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
# INICIALIZAÇÃO GLOBAL DE SEGURANÇA, LOGIN E CONTROLE DE TRÁFEGO
# ==============================================================================
csrf = CSRFProtect()
login_manager = LoginManager()
limiter = Limiter(
    key_func=get_remote_address,
    default_limits=["200 per hour", "60 per minute"],
    storage_uri="memory://",
)

# Chaves salvas na sessão durante a simulação (limpas ao retornar ao dashboard)
CHAVES_SESSAO_SIMULACAO = (
    "dados_banco",
    "dados_carga",
    "dados_transporte",
    "dados_planejamento",
    "plano_frota",
    "dados_diesel",
    "resultado_diesel",
    "dados_detonacao",
)

# Dados padrão caso o módulo portal_noticias não esteja disponível
DADOS_PORTAL_VAZIO = {
    "noticias_mineracao": [],
    "lancamentos_equipamentos": [],
    "normas_mineracao": [],
}


# ==============================================================================
# FUNÇÕES AUXILIARES DE CONFIGURAÇÃO
# ==============================================================================
def _em_producao() -> bool:
    """Identifica se a aplicação está rodando em ambiente de produção."""
    return os.environ.get("FLASK_ENV") == "production"


def _registrar_blueprints(app: Flask) -> None:
    """Registra todos os módulos operacionais e exceções de CSRF para APIs JSON."""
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
        auth_bp,
        porques_bp,
    ]

    if gerador_pro_bp is not None:
        blueprints.append(gerador_pro_bp)
        logger.info("Blueprint gerador_pro registrado em /gerador-pro.")

    for bp in blueprints:
        app.register_blueprint(bp)

    # Isenta rotas de API JSON (requisições via fetch/JS) da verificação CSRF
    csrf.exempt(maquinas_bp)
    csrf.exempt(analises_bp)


def _registrar_cabecalhos(app: Flask) -> None:
    """Aplica cabeçalhos de cache e proteção HTTP em todas as respostas."""
    @app.after_request
    def aplicar_cabecalhos_resposta(response):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
        return response


def _registrar_rotas_principais(app: Flask) -> None:
    """Define a página inicial, o dashboard e a limpeza da sessão."""
    @app.route("/")
    def home():
        dados_portal = (
            obter_dados_portal()
            if obter_dados_portal is not None
            else DADOS_PORTAL_VAZIO
        )
        return render_template("index.html", **dados_portal)

    @app.route("/dashboard")
    def dashboard():
        return render_template("dashboard.html")

    @app.route("/voltar_dashboard")
    def voltar_dashboard():
        for chave in CHAVES_SESSAO_SIMULACAO:
            session.pop(chave, None)
        return redirect(url_for("dashboard"))


def _registrar_seo(app: Flask) -> None:
    """Expõe robots.txt e sitemap.xml sem limitação de requisições."""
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
        urls = [
            ("https://mineracore.com.br/", "1.0"),
            ("https://mineracore.com.br/5-porques", "0.9"),
            ("https://mineracore.com.br/dashboard", "0.8"),
            ("https://mineracore.com.br/central-analises", "0.8"),
            ("https://mineracore.com.br/detonacao", "0.8"),
        ]
        if gerador_pro_bp is not None:
            urls.append(("https://mineracore.com.br/gerador-pro", "0.8"))

        entradas = "\n".join(
            f"    <url><loc>{loc}</loc><priority>{prio}</priority></url>"
            for loc, prio in urls
        )
        xml = (
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            f"{entradas}\n"
            "</urlset>"
        )
        return xml, 200, {"Content-Type": "application/xml"}


def _registrar_erros(app: Flask) -> None:
    """Redireciona rotas inexistentes de volta para o dashboard."""
    @app.errorhandler(404)
    def pagina_nao_encontrada(_erro):
        return redirect(url_for("dashboard"))


# ==============================================================================
# FÁBRICA DA APLICAÇÃO FLASK (APPLICATION FACTORY)
# ==============================================================================
def create_app() -> Flask:
    app = Flask(__name__)
    is_prod = _em_producao()
    secret_key = os.environ.get("SECRET_KEY")

    if is_prod and not secret_key:
        logger.warning("SECRET_KEY não definida em produção; gerando chave temporária.")

    app.secret_key = secret_key or os.urandom(32)
    app.config.update(
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SECURE=is_prod,
        SESSION_COOKIE_SAMESITE="Lax",
        MAX_CONTENT_LENGTH=1 * 1024 * 1024,
        SQLALCHEMY_DATABASE_URI="sqlite:///mineracore.db",
        SQLALCHEMY_TRACK_MODIFICATIONS=False,
    )

    # Vincula extensões de segurança, controle de tráfego, banco e login
    csrf.init_app(app)
    limiter.init_app(app)
    db.init_app(app)
    login_manager.init_app(app)

    login_manager.login_view = "auth.login"
    login_manager.login_message = "Faça login para acessar esta página."
    login_manager.login_message_category = "erro"

    @login_manager.user_loader
    def carregar_usuario(user_id):
        try:
            return db.session.get(Usuario, int(user_id))
        except (TypeError, ValueError):
            return None

    _registrar_blueprints(app)
    _registrar_cabecalhos(app)
    _registrar_rotas_principais(app)
    _registrar_seo(app)
    _registrar_erros(app)

    # Garante que as tabelas (usuarios e analises_5_porques) existam ao iniciar no servidor
    with app.app_context():
        db.create_all()
        logger.info("Tabelas do banco de dados verificadas/criadas.")

    return app


app = create_app()

if __name__ == "__main__":
    app.run(debug=not _em_producao())