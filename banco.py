# banco.py
from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import generate_password_hash, check_password_hash
from flask_login import UserMixin
from datetime import datetime, timezone

# Cria o objeto "db", que é a ponte entre o Python e o banco de dados
db = SQLAlchemy()

# Cada class vira uma tabela, e cada campo abaixo vira uma coluna
class Usuario(UserMixin, db.Model):
    __tablename__ = "usuarios"

    id = db.Column(db.Integer, primary_key=True)
    nome = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(150), unique=True, nullable=False)
    senha_hash = db.Column(db.String(255), nullable=False)

    def definir_senha(self, senha):
        self.senha_hash = generate_password_hash(senha)

    def verificar_senha(self, senha):
        return check_password_hash(self.senha_hash, senha)
    
class Analise5Porques(db.Model):
    __tablename__ = "analises_5_porques"

    id = db.Column(db.Integer, primary_key=True)
    usuario_id = db.Column(db.Integer, db.ForeignKey("usuarios.id"), nullable=False)
    tipo_evento = db.Column(db.String(100), nullable=False)
    setor = db.Column(db.String(100), nullable=False)
    norma = db.Column(db.String(50), nullable=False)
    descricao = db.Column(db.Text, nullable=False)
    resultado_ia = db.Column(db.Text, nullable=False)
    criado_em = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)