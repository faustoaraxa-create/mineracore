from flask import Blueprint, render_template

gerador_pro_bp = Blueprint(
    "gerador_pro",
    __name__,
    template_folder="../templates",
    static_folder="../static",
)


@gerador_pro_bp.route("/gerador-pro", methods=["GET"])
def gerador_pro() -> str:
    """Renderiza o editor dinâmico de Procedimento Operacional (PRO / POP)."""
    return render_template("gerador_pro.html")