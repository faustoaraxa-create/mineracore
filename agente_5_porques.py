# agente_5_porques.py
import logging
import os
from flask import Blueprint, flash, redirect, render_template, request, url_for
from flask_login import current_user, login_required
from google import genai
from google.genai import errors
from banco import db, Analise5Porques

logger = logging.getLogger("mineracore")

# ==============================================================================
# BLUEPRINT DO AGENTE DE ANÁLISE 5 PORQUÊS (IA)
# ==============================================================================
porques_bp = Blueprint("porques", __name__)

MODELO_GEMINI = "gemini-3.5-flash-lite"


def _carregar_historico():
    """Retorna apenas as análises salvas pelo usuário logado."""
    if not current_user.is_authenticated:
        return []
    return (
        Analise5Porques.query
        .filter_by(usuario_id=current_user.id)
        .order_by(Analise5Porques.criado_em.desc())
        .all()
    )


def gerar_analise_5_porques(tipo_evento, setor, norma, descricao):
    """Chama a API do Gemini e devolve a análise estruturada em texto."""
    api_key = os.getenv("GEMINI_API_KEY_5_PORQUES")
    if not api_key:
        raise RuntimeError("Chave GEMINI_API_KEY_5_PORQUES não encontrada no .env.")

    prompt = f"""Você é um especialista técnico em segurança e operações de mineração.
Analise a ocorrência abaixo usando a metodologia dos 5 Porquês com foco prático e objetivo.

Dados da ocorrência:
- Tipo de evento: {tipo_evento}
- Setor / Frente: {setor}
- Norma de referência: {norma}
- Descrição do ocorrido: {descricao}

Estruture a resposta exatamente nestas seções:
1. Resumo do Evento
2. Análise dos 5 Porquês (1º ao 5º, cada um aprofundando o anterior)
3. Causa Raiz Provável
4. Enquadramento Normativo ({norma})
5. Ações Corretivas e Preventivas (lista prática e objetiva)

Regras:
- Responda em português do Brasil.
- Não invente dados, datas, nomes ou números que não foram informados.
- Se a descrição estiver curta demais, sinalize o que precisa ser investigado em campo."""

    client = genai.Client(api_key=api_key)
    resposta = client.models.generate_content(
        model=MODELO_GEMINI,
        contents=prompt,
    )
    return (resposta.text or "").strip() or "A IA não retornou texto. Tente novamente."


# ==============================================================================
# ROTA PRINCIPAL: FORMULÁRIO + GERAÇÃO COM IA
# ==============================================================================
@porques_bp.route("/5-porques", methods=["GET", "POST"])
def pagina_5_porques():
    dados = {}
    resultado_ia = None

    if request.method == "POST":
        tipo_evento = request.form.get("tipo_evento", "").strip()
        setor = request.form.get("setor", "").strip()
        norma = request.form.get("norma", "").strip()
        descricao = request.form.get("descricao", "").strip()

        dados = {
            "tipo_evento": tipo_evento,
            "setor": setor,
            "norma": norma,
            "descricao": descricao,
        }

        if not tipo_evento or not setor or not norma or not descricao:
            flash("Preencha todos os campos para gerar a análise.", "erro")
        else:
            try:
                resultado_ia = gerar_analise_5_porques(
                    tipo_evento, setor, norma, descricao
                )
            except errors.APIError as erro:
                logger.warning("Erro da API Gemini nos 5 Porquês: %s", erro)
                if getattr(erro, "code", None) == 429:
                    flash("Limite gratuito da IA atingido agora. Aguarde um minuto e tente de novo.", "erro")
                else:
                    flash("Não foi possível consultar a IA no momento. Verifique a chave ou tente novamente.", "erro")
            except RuntimeError as erro:
                logger.error("%s", erro)
                flash(str(erro), "erro")
            except Exception:
                logger.exception("Erro inesperado ao gerar análise 5 Porquês.")
                flash("Erro inesperado ao gerar a análise. Tente novamente.", "erro")

    return render_template(
        "5_porques.html",
        dados=dados,
        resultado_ia=resultado_ia,
        historico=_carregar_historico(),
    )


# ==============================================================================
# ROTA PROTEGIDA: SALVAR ANÁLISE NO HISTÓRICO DO USUÁRIO
# ==============================================================================
@porques_bp.route("/5-porques/salvar", methods=["POST"])
@login_required
def salvar_analise():
    tipo_evento = request.form.get("tipo_evento", "").strip()
    setor = request.form.get("setor", "").strip()
    norma = request.form.get("norma", "").strip()
    descricao = request.form.get("descricao", "").strip()
    resultado_ia = request.form.get("resultado_ia", "").strip()

    if not tipo_evento or not setor or not norma or not descricao or not resultado_ia:
        flash("Gere uma análise completa antes de salvar.", "erro")
        return redirect(url_for("porques.pagina_5_porques"))

    nova_analise = Analise5Porques(
        usuario_id=current_user.id,
        tipo_evento=tipo_evento,
        setor=setor,
        norma=norma,
        descricao=descricao,
        resultado_ia=resultado_ia,
    )
    db.session.add(nova_analise)
    db.session.commit()

    flash("Análise salva no seu histórico.", "sucesso")
    return redirect(url_for("porques.pagina_5_porques"))