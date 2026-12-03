from flask import Blueprint, render_template, request

analises_bp = Blueprint("central_analises", __name__)


@analises_bp.route("/central-analises")
def pagina_central_analises():
    return render_template("central_analises.html")


@analises_bp.route("/gerador-dashboard")
def pagina_gerador_dashboard():
    tipo_analise = request.args.get("tipo", "producao")
    return render_template("gerador_dashboard.html", tipo_analise=tipo_analise)