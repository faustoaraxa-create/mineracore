import math
from flask import Blueprint, render_template, request, session, redirect, url_for

diesel_bp = Blueprint("diesel_bp", __name__)

# Catálogo genérico por porte/potência (válido para qualquer marca: CAT, Komatsu, Volvo, Axor, Sany, XCMG, Shacman, etc.)
PORTES_EQUIPAMENTOS = {
    "vocacional_pesado": {
        "nome": "Vocacional Pesado 6x4 / 8x4 (380 – 500 HP)",
        "potencia_hp": 440,
        "faixa_torque": "1.100 – 1.400 RPM",
    },
    "articulado": {
        "nome": "Caminhão Articulado 30t – 45t (400 – 520 HP)",
        "potencia_hp": 470,
        "faixa_torque": "1.100 – 1.350 RPM",
    },
    "fora_estrada_medio": {
        "nome": "Fora de Estrada 60t – 100t (750 – 1.150 HP)",
        "potencia_hp": 1000,
        "faixa_torque": "1.200 – 1.450 RPM",
    },
    "fora_estrada_grande": {
        "nome": "Fora de Estrada > 130t (1.350 – 1.600 HP)",
        "potencia_hp": 1450,
        "faixa_torque": "1.200 – 1.400 RPM",
    },
}


class CalculadoraConsumoDiesel:
    """
    Calcula o consumo horário (operação + marcha lenta), volume total,
    autonomia útil e custo de diesel para equipamentos individuais
    e consolida frotas completas de lavra.
    """

    CONSUMO_ESPECIFICO_PADRAO = 0.22  # Litros por HP·hora em regime padrão
    RESERVA_SEGURANCA_TANQUE = 0.40   # Reserva operacional recomendada de 40%
    FATOR_UTILIZACAO_TANQUE = 0.60    # 60% de volume útil consumido entre paradas

    # Multiplicadores conforme a faixa de rotação / torque em que o motor opera
    FATORES_ROTACAO = {
        "economica": 0.90,     # Faixa de pico de torque (menor consumo específico)
        "normal": 1.00,        # Regime padrão de operação
        "alta_rotacao": 1.15,  # Sobre-giro / fora da faixa econômica
    }

    # Percentual médio da potência HP consumido por hora em marcha lenta (idle)
    FATOR_IDLE_COM_AC = 0.024  # ~2,4% da potência HP em L/h (com ar-condicionado ligado)
    FATOR_IDLE_SEM_AC = 0.017  # ~1,7% da potência HP em L/h (sem ar-condicionado)

    def __init__(
        self,
        equipamento: str,
        quantidade: int,
        potencia_hp: float,
        fator_carga: float,
        consumo_manual: float,
        horas_operacao: float,
        capacidade_tanque: float,
        preco_diesel: float,
        # Parâmetros opcionais novos (mantêm retrocompatibilidade se omitidos)
        regime_rotacao: str = "normal",
        horas_marcha_lenta: float = 0.0,
        ar_condicionado: bool = True,
        consumo_idle_manual: float = 0.0,
    ):
        self.equipamento = equipamento
        self.quantidade = max(1, quantidade)
        self.potencia_hp = max(0.0, potencia_hp)
        self.fator_carga = max(0.0, fator_carga)
        self.consumo_manual = max(0.0, consumo_manual)
        self.horas_operacao = max(0.0, horas_operacao)
        self.capacidade_tanque = max(0.0, capacidade_tanque)
        self.preco_diesel = max(0.0, preco_diesel)

        self.regime_rotacao = regime_rotacao if regime_rotacao in self.FATORES_ROTACAO else "normal"
        self.horas_marcha_lenta = max(0.0, horas_marcha_lenta)
        self.ar_condicionado = ar_condicionado
        self.consumo_idle_manual = max(0.0, consumo_idle_manual)

    @staticmethod
    def formatar_br(valor: float, casas: int = 2) -> str:
        """Formata números no padrão brasileiro (ex: 1.250,50)."""
        texto = f"{valor:,.{casas}f}"
        return texto.replace(",", "X").replace(".", ",").replace("X", ".")

    def calcular_consumo_unitario_lh(self) -> float:
        """Calcula o consumo horário em operação produtiva (L/h) de 1 máquina."""
        if self.consumo_manual > 0:
            return self.consumo_manual
        fator_rpm = self.FATORES_ROTACAO.get(self.regime_rotacao, 1.00)
        return self.potencia_hp * self.fator_carga * self.CONSUMO_ESPECIFICO_PADRAO * fator_rpm

    def calcular_consumo_idle_unitario_lh(self) -> float:
        """Calcula o consumo horário em marcha lenta / parado ligado (L/h) de 1 máquina."""
        if self.consumo_idle_manual > 0:
            return self.consumo_idle_manual
        fator_idle = self.FATOR_IDLE_COM_AC if self.ar_condicionado else self.FATOR_IDLE_SEM_AC
        return self.potencia_hp * fator_idle

    def calcular_autonomia(self, consumo_medio_ponderado_lh: float) -> tuple[float, float, float, int]:
        """Calcula volume útil (60%), reserva (40%), autonomia em horas e paradas de comboio."""
        horas_totais_motor = self.horas_operacao + self.horas_marcha_lenta
        if consumo_medio_ponderado_lh > 0 and self.capacidade_tanque > 0:
            volume_util = self.capacidade_tanque * self.FATOR_UTILIZACAO_TANQUE
            volume_reserva = self.capacidade_tanque * self.RESERVA_SEGURANCA_TANQUE
            autonomia_horas = volume_util / consumo_medio_ponderado_lh
            qtd_abastecimentos = max(0, math.ceil((horas_totais_motor / autonomia_horas) - 1))
            return volume_util, volume_reserva, autonomia_horas, qtd_abastecimentos
        return 0.0, 0.0, 0.0, 0

    def gerar_item_frota(self) -> dict:
        """Retorna os valores numéricos brutos e formatados de um item/grupo da frota."""
        # 1. Consumo em operação produtiva
        consumo_unitario_lh = self.calcular_consumo_unitario_lh()
        consumo_grupo_lh = consumo_unitario_lh * self.quantidade
        litros_operacao = consumo_grupo_lh * self.horas_operacao

        # 2. Consumo em marcha lenta (parado ligado)
        consumo_idle_unitario_lh = self.calcular_consumo_idle_unitario_lh()
        consumo_idle_grupo_lh = consumo_idle_unitario_lh * self.quantidade
        litros_idle = consumo_idle_grupo_lh * self.horas_marcha_lenta

        # 3. Totais consolidados do grupo (operação + marcha lenta)
        litros_totais = litros_operacao + litros_idle
        custo_hora = consumo_grupo_lh * self.preco_diesel
        custo_idle = litros_idle * self.preco_diesel
        custo_total = litros_totais * self.preco_diesel

        # 4. Autonomia baseada no consumo médio real do motor (considerando tempo parado ligado)
        horas_motor_totais = self.horas_operacao + self.horas_marcha_lenta
        if horas_motor_totais > 0:
            consumo_medio_unitario_lh = (
                (consumo_unitario_lh * self.horas_operacao)
                + (consumo_idle_unitario_lh * self.horas_marcha_lenta)
            ) / horas_motor_totais
        else:
            consumo_medio_unitario_lh = consumo_unitario_lh

        (
            volume_util_abastecimento,
            volume_reserva,
            autonomia_horas,
            qtd_abastecimentos,
        ) = self.calcular_autonomia(consumo_medio_unitario_lh)

        # Rótulo amigável do regime aplicado
        rotulos_rpm = {
            "economica": "Faixa Econômica",
            "normal": "Padrão",
            "alta_rotacao": "Alta Rotação",
        }
        if self.consumo_manual > 0:
            regime_texto = "Manual"
        else:
            regime_texto = f"{int(round(self.fator_carga * 100))}% ({rotulos_rpm[self.regime_rotacao]})"

        return {
            # Valores numéricos puros (usados na consolidação e futuros salvamentos em banco)
            "equipamento": self.equipamento,
            "quantidade": self.quantidade,
            "potencia_hp": self.potencia_hp,
            "regime_texto": regime_texto,
            "regime_rotacao": self.regime_rotacao,
            "horas_operacao": self.horas_operacao,
            "horas_marcha_lenta": self.horas_marcha_lenta,
            "ar_condicionado": self.ar_condicionado,
            "capacidade_tanque": self.capacidade_tanque,
            "preco_diesel": self.preco_diesel,
            "consumo_unitario_lh_num": consumo_unitario_lh,
            "consumo_grupo_lh_num": consumo_grupo_lh,
            "consumo_idle_unitario_lh_num": consumo_idle_unitario_lh,
            "litros_operacao_num": litros_operacao,
            "litros_idle_num": litros_idle,
            "litros_totais_num": litros_totais,
            "custo_hora_num": custo_hora,
            "custo_idle_num": custo_idle,
            "custo_total_num": custo_total,
            "volume_abastecimento_num": volume_util_abastecimento,
            "volume_reserva_num": volume_reserva,
            # Valores formatados para exibição direta no HTML
            "consumo_unitario_lh": self.formatar_br(consumo_unitario_lh, 2),
            "consumo_grupo_lh": self.formatar_br(consumo_grupo_lh, 2),
            "consumo_idle_unitario_lh": self.formatar_br(consumo_idle_unitario_lh, 2),
            "litros_operacao": self.formatar_br(litros_operacao, 2),
            "litros_idle": self.formatar_br(litros_idle, 2),
            "litros_totais": self.formatar_br(litros_totais, 2),
            "custo_idle": self.formatar_br(custo_idle, 2),
            "custo_total": self.formatar_br(custo_total, 2),
            "autonomia_horas": self.formatar_br(autonomia_horas, 1),
            "qtd_abastecimentos": qtd_abastecimentos,
            "volume_abastecimento": self.formatar_br(volume_util_abastecimento, 0),
        }

    @classmethod
    def consolidar_frota(cls, lista_itens: list, produtividade_th: float = 0.0) -> dict | None:
        """Soma todos os equipamentos cadastrados na frente e calcula os KPIs globais."""
        if not lista_itens:
            return None

        total_maquinas = sum(item["quantidade"] for item in lista_itens)
        consumo_frota_lh = sum(item["consumo_grupo_lh_num"] for item in lista_itens)
        litros_idle_totais = sum(item.get("litros_idle_num", 0.0) for item in lista_itens)
        litros_totais = sum(item["litros_totais_num"] for item in lista_itens)
        custo_hora = sum(item["custo_hora_num"] for item in lista_itens)
        custo_idle_total = sum(item.get("custo_idle_num", 0.0) for item in lista_itens)
        custo_total = sum(item["custo_total_num"] for item in lista_itens)
        total_paradas_comboio = sum(item["qtd_abastecimentos"] * item["quantidade"] for item in lista_itens)

        # Percentual do diesel total gasto exclusivamente em marcha lenta
        percentual_idle = (litros_idle_totais / litros_totais * 100.0) if litros_totais > 0 else 0.0

        # Indicadores por tonelada considerando o consumo real total (operação + marcha lenta)
        horas_op_total_frota = sum(
            item["horas_operacao"] * item["quantidade"] for item in lista_itens
        )
        toneladas_totais = produtividade_th * (
            max((item["horas_operacao"] for item in lista_itens), default=0.0)
        )

        if produtividade_th > 0 and toneladas_totais > 0 and litros_totais > 0:
            litros_por_ton = cls.formatar_br(litros_totais / toneladas_totais, 3)
            custo_por_ton = cls.formatar_br(custo_total / toneladas_totais, 2)
        elif produtividade_th > 0 and consumo_frota_lh > 0:
            litros_por_ton = cls.formatar_br(consumo_frota_lh / produtividade_th, 3)
            custo_por_ton = cls.formatar_br(custo_hora / produtividade_th, 2)
        else:
            litros_por_ton = None
            custo_por_ton = None

        return {
            "total_grupos": len(lista_itens),
            "total_maquinas": total_maquinas,
            "consumo_frota_lh": cls.formatar_br(consumo_frota_lh, 2),
            "litros_idle_totais": cls.formatar_br(litros_idle_totais, 2),
            "litros_totais": cls.formatar_br(litros_totais, 2),
            "percentual_idle": cls.formatar_br(percentual_idle, 1),
            "custo_hora": cls.formatar_br(custo_hora, 2),
            "custo_idle_total": cls.formatar_br(custo_idle_total, 2),
            "custo_total": cls.formatar_br(custo_total, 2),
            "total_paradas_comboio": total_paradas_comboio,
            "litros_por_ton": litros_por_ton,
            "custo_por_ton": custo_por_ton,
            "produtividade_th": cls.formatar_br(produtividade_th, 1) if produtividade_th > 0 else "",
        }


def _ler_float(campo: str, padrao: float = 0.0) -> float:
    """Lê um campo numérico do formulário aceitando vírgula ou ponto decimal."""
    valor_bruto = request.form.get(campo, "").strip().replace(",", ".")
    if not valor_bruto:
        return padrao
    try:
        return float(valor_bruto)
    except ValueError:
        return padrao


@diesel_bp.route("/consumo_diesel", methods=["GET", "POST"])
def consumo_diesel():
    lista_frota = session.get("lista_frota_diesel", [])
    produtividade_salva = session.get("produtividade_diesel_th", 0.0)
    ultimo_preco = session.get("ultimo_preco_diesel", 6.15)
    ultimas_horas = session.get("ultimas_horas_diesel", 12.0)

    if request.method == "POST":
        acao = request.form.get("acao", "adicionar")

        # Atualiza apenas a produtividade global da frente sem precisar cadastrar máquina
        if acao == "atualizar_producao":
            produtividade_salva = _ler_float("produtividade_global", 0.0)
            session["produtividade_diesel_th"] = produtividade_salva
        else:
            equipamento = request.form.get("equipamento", "").strip()
            quantidade = int(_ler_float("quantidade", 1))
            potencia_hp = _ler_float("potencia_hp", 0.0)
            fator_carga = _ler_float("fator_carga", 0.50)
            consumo_manual = _ler_float("consumo_manual", 0.0)
            horas_operacao = _ler_float("horas_operacao", 12.0)
            capacidade_tanque = _ler_float("capacidade_tanque", 600.0)
            preco_diesel = _ler_float("preco_diesel", 6.15)
            prod_form = _ler_float("producao_ton", 0.0)

            # Leitura dos novos campos opcionais (faixa de rotação e marcha lenta)
            regime_rotacao = request.form.get("regime_rotacao", "normal").strip()
            horas_marcha_lenta = _ler_float("horas_marcha_lenta", 0.0)
            ar_condicionado = request.form.get("ar_condicionado", "sim") == "sim"
            consumo_idle_manual = _ler_float("consumo_idle_manual", 0.0)

            if prod_form > 0:
                produtividade_salva = prod_form
                session["produtividade_diesel_th"] = produtividade_salva

            session["ultimo_preco_diesel"] = preco_diesel
            session["ultimas_horas_diesel"] = horas_operacao
            ultimo_preco = preco_diesel
            ultimas_horas = horas_operacao

            if equipamento and (potencia_hp > 0 or consumo_manual > 0):
                calc = CalculadoraConsumoDiesel(
                    equipamento=equipamento,
                    quantidade=quantidade,
                    potencia_hp=potencia_hp,
                    fator_carga=fator_carga,
                    consumo_manual=consumo_manual,
                    horas_operacao=horas_operacao,
                    capacidade_tanque=capacidade_tanque,
                    preco_diesel=preco_diesel,
                    regime_rotacao=regime_rotacao,
                    horas_marcha_lenta=horas_marcha_lenta,
                    ar_condicionado=ar_condicionado,
                    consumo_idle_manual=consumo_idle_manual,
                )
                lista_frota.append(calc.gerar_item_frota())
                session["lista_frota_diesel"] = lista_frota

    consolidado = CalculadoraConsumoDiesel.consolidar_frota(lista_frota, produtividade_salva)

    return render_template(
        "consumo_diesel.html",
        lista_frota=lista_frota,
        consolidado=consolidado,
        portes_equipamentos=PORTES_EQUIPAMENTOS,
        produtividade_th=produtividade_salva if produtividade_salva > 0 else "",
        ultimo_preco=ultimo_preco,
        ultimas_horas=ultimas_horas,
    )


@diesel_bp.route("/remover_item_diesel/<int:indice>", methods=["POST"])
def remover_item_diesel(indice: int):
    lista_frota = session.get("lista_frota_diesel", [])
    if 0 <= indice < len(lista_frota):
        lista_frota.pop(indice)
        session["lista_frota_diesel"] = lista_frota
    return redirect(url_for("diesel_bp.consumo_diesel"))


@diesel_bp.route("/limpar_diesel")
def limpar_diesel():
    session.pop("lista_frota_diesel", None)
    session.pop("produtividade_diesel_th", None)
    session.pop("dados_diesel", None)
    session.pop("resultado_diesel", None)
    return redirect(url_for("diesel_bp.consumo_diesel"))