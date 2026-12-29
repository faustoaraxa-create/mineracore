# auth.py
from flask import Blueprint, flash, redirect, render_template, request, url_for
from flask_login import login_required, login_user, logout_user
from banco import db, Usuario

# ==============================================================================
# BLUEPRINT DE AUTENTICAÇÃO (CADASTRO, LOGIN E LOGOUT)
# ==============================================================================
auth_bp = Blueprint("auth", __name__)


# ==============================================================================
# ROTA: CADASTRO DE USUÁRIO
# ==============================================================================
# Dica: quando criar o cadastro de empresa no futuro, pode trocar "/cadastro"
# por "/cadastro-usuario" para deixar os endereços bem separados.
@auth_bp.route("/cadastro-usuario", methods=["GET", "POST"])
def cadastro_usuario():
    # POST: o usuário preencheu o formulário e clicou em cadastrar
    if request.method == "POST":
        # Remove espaços extras nas pontas; no e-mail, padrona tudo em minúsculo
        nome = request.form.get("nome", "").strip()
        email = request.form.get("email", "").strip().lower()
        senha = request.form.get("senha", "")

        # Validação 1: impede salvar campos em branco
        if not nome or not email or not senha:
            flash("Preencha todos os campos.", "erro")
            return redirect(url_for("auth.cadastro_usuario"))

        # Validação 2: exige tamanho mínimo para a senha
        if len(senha) < 6:
            flash("A senha precisa ter pelo menos 6 caracteres.", "erro")
            return redirect(url_for("auth.cadastro_usuario"))

        # Validação 3: impede dois usuários com o mesmo e-mail no banco
        if Usuario.query.filter_by(email=email).first():
            flash("Este e-mail já está cadastrado.", "erro")
            return redirect(url_for("auth.cadastro_usuario"))

        # Cria o registro, embaralha a senha (hash) e grava no banco de dados
        novo_usuario = Usuario(nome=nome, email=email)
        novo_usuario.definir_senha(senha)
        db.session.add(novo_usuario)
        db.session.commit()

        flash("Conta criada com sucesso! Agora faça login.", "sucesso")
        return redirect(url_for("auth.login"))

    # GET: apenas abre a tela de cadastro (nome todo minúsculo para evitar erro no Linux)
    return render_template("cadastro_usuario.html")


# ==============================================================================
# ROTA: LOGIN
# ==============================================================================
@auth_bp.route("/login", methods=["GET", "POST"])
def login():
    # POST: confere e-mail e senha enviados pelo formulário
    if request.method == "POST":
        email = request.form.get("email", "").strip().lower()
        senha = request.form.get("senha", "")

        # Busca o usuário no banco pelo e-mail digitado
        usuario = Usuario.query.filter_by(email=email).first()

        # Só entrega o "crachá" (sessão) se o usuário existir e a senha bater com o hash
        if usuario and usuario.verificar_senha(senha):
            login_user(usuario)
            return redirect(url_for("dashboard"))

        # Mensagem genérica de propósito (não entrega se o erro foi no e-mail ou na senha)
        flash("E-mail ou senha inválidos.", "erro")
        return redirect(url_for("auth.login"))

    # GET: apenas abre a tela de login
    return render_template("login.html")


# ==============================================================================
# ROTA: LOGOUT (SAIR DA CONTA)
# ==============================================================================
@auth_bp.route("/logout")
@login_required  # Só permite acessar esta rota se o usuário estiver logado
def logout():
    # Remove o "crachá" da sessão e volta para a página inicial
    logout_user()
    flash("Você saiu da sua conta.", "sucesso")
    return redirect(url_for("home"))