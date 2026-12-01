import math
from flask import Blueprint, render_template, request, session, redirect, url_for

diesel_bp = Blueprint("diesel_bp", __name__)

# Catálogo genérico por porte/potência (válido para qualquer marca: CAT, Komatsu, Volvo, Axor, Sany, XCMG, Shacman, etc.)
PORTES_EQUIPAMENTOS = {
    "vocacional_pesado": {
        "nome": "Vocacional Pesado 6x4 / 8x4 (380 – 500 HP)",
        "potencia_hp": 440,
        "capacidade_tanque": 400,
        "regime_info": "Vocacional: faixa econômica entre 1.100 e 1.450 RPM.",
    },
    "articulado": {
        "nome": "Caminhão Articulado 30t – 45t (400 – 520 HP)",
        "potencia_hp": 470,
        "capacidade_tanque": 550,
        "regime_info": "Articulado: operação nominal entre 1.300 e 1.800 RPM.",
    },
    "fora_estrada_medio": {
        "nome": "Fora de Estrada 60t – 100t (750 – 1.150 HP)",
        "potencia_hp": 1000,
        "capacidade_tanque": 1100,
        "regime_info": "Fora de Estrada (~2.000 RPM contínuo): mantenha Rotação Nominal — Padrão (0%) ou Modo Eco (-10%).",
    },
    "fora_estrada_grande": {
        "nome": "Fora de Estrada > 130t (1.350 – 1.600 HP)",
        "potencia_hp": 1450,
        "capacidade_tanque": 1900,
        "regime_info": "Fora de Estrada Grande Porte (~2.000 RPM contínuo): mantenha Rotação Nominal — Padrão (0%) ou Modo Eco (-10%).",
    },
}


class CalculadoraConsumoDiesel:
    """
    Calcula o consumo horário (operação + marcha lenta), volume total,
    autonomia útil e custo de diesel para equipamentos individuais
    e consolida frotas completas de lavra.
    """

    CONSUMO_ESPECIFICO_PADRAO = 0.18  # Litros por HP·hora em regime padrão
    RESERVA_SEGURANCA_TANQUE = 0.40   # Reserva operacional recomendada de 40%
    FATOR_UTILIZACAO_TANQUE = 0.60    # 60% de volume útil consumido entre paradas

    FATORES_ROTACAO = {
        "economica": 0.90,     # Rotação Econômica / Modo Eco (-10%)
        "normal": 1.00,        # Rotação Nominal — Padrão (0%)
        "alta_rotacao": 1.15,  # Rotação Alto Giro (+15%)
    }

    ROTULOS_ROTACAO = {
        "economica": "Operando em Rotação Econômica / Modo Eco (-10%)",
        "normal": "Operando em Rotação Nominal — Padrão (0%)",
        "alta_rotacao": "Operando em Rotação Alto Giro (+15%)",
    }

    SEVERIDADES_CICLO = {
        0.35: "Leve (35%)",
        0.50: "Média (50%)",
        0.65: "Severa (65%)",
        0.80: "Muito Severa (80%)",
    }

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

    def obter_rotulo_severidade(self) -> str:
        """Retorna a classificação textual da severidade do ciclo."""
        if self.consumo_manual > 0:
            return "Telemetria Manual"
        chave = round(self.fator_carga, 2)
        if chave in self.SEVERIDADES_CICLO:
            return self.SEVERIDADES_CICLO[chave]
        return f"Personalizada ({int(round(self.fator_carga * 100))}%)"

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
        consumo_unitario_lh = self.calcular_consumo_unitario_lh()
        consumo_grupo_lh = consumo_unitario_lh * self.quantidade
        litros_operacao = consumo_grupo_lh * self.horas_operacao
        custo_operacao = litros_operacao * self.preco_diesel

        if self.consumo_manual > 0:
            fator_atual = self.FATORES_ROTACAO.get(self.regime_rotacao, 1.00)
            consumo_base_neutro = self.consumo_manual / fator_atual
        else:
            consumo_base_neutro = self.potencia_hp * self.fator_carga * self.CONSUMO_ESPECIFICO_PADRAO

        litros_op_economica = (
            consumo_base_neutro * self.FATORES_ROTACAO["economica"] * self.quantidade * self.horas_operacao
        )
        litros_op_alta = (
            consumo_base_neutro * self.FATORES_ROTACAO["alta_rotacao"] * self.quantidade * self.horas_operacao
        )
        custo_op_economica = litros_op_economica * self.preco_diesel
        custo_op_alta = litros_op_alta * self.preco_diesel

        consumo_idle_unitario_lh = self.calcular_consumo_idle_unitario_lh()
        consumo_idle_grupo_lh = consumo_idle_unitario_lh * self.quantidade
        litros_idle = consumo_idle_grupo_lh * self.horas_marcha_lenta

        litros_totais = litros_operacao + litros_idle
        custo_hora = consumo_grupo_lh * self.preco_diesel
        custo_idle = litros_idle * self.preco_diesel
        custo_total = litros_totais * self.preco_diesel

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

        severidade_texto = self.obter_rotulo_severidade()
        if self.consumo_manual > 0:
            rotacao_texto = "Consumo real informado manualmente"
            regime_texto = "Manual"
        else:
            rotacao_texto = self.ROTULOS_ROTACAO[self.regime_rotacao]
            regime_texto = f"Severidade {severidade_texto} · {rotacao_texto}"

        return {
            "equipamento": self.equipamento,
            "quantidade": self.quantidade,
            "potencia_hp": self.potencia_hp,
            "severidade_texto": severidade_texto,
            "rotacao_texto": rotacao_texto,
            "regime_texto": regime_texto,
            "regime_rotacao": self.regime_rotacao,
            "horas_operacao": self.horas_operacao,
            "horas_marcha_lenta": self.horas_marcha_lenta,
            "ar_condicionado": self.ar_condicionado,
            "capacidade_tanque": self.capacidade_tanque,
            "preco_diesel": self.preco_diesel,
            "consumo_unitario_lh_num": consumo_unitario_lh,
            "consumo_grupo_lh_num": consumo_grupo_lh,
            "consumo_medio_unitario_lh_num": consumo_medio_unitario_lh,
            "consumo_idle_unitario_lh_num": consumo_idle_unitario_lh,
            "consumo_idle_grupo_lh_num": consumo_idle_grupo_lh,
            "litros_operacao_num": litros_operacao,
            "custo_operacao_num": custo_operacao,
            "litros_op_economica_num": litros_op_economica,
            "litros_op_alta_num": litros_op_alta,
            "custo_op_economica_num": custo_op_economica,
            "custo_op_alta_num": custo_op_alta,
            "litros_idle_num": litros_idle,
            "litros_totais_num": litros_totais,
            "custo_hora_num": custo_hora,
            "custo_idle_num": custo_idle,
            "custo_total_num": custo_total,
            "volume_abastecimento_num": volume_util_abastecimento,
            "volume_reserva_num": volume_reserva,
            "consumo_unitario_lh": self.formatar_br(consumo_unitario_lh, 2),
            "consumo_grupo_lh": self.formatar_br(consumo_grupo_lh, 2),
            "consumo_medio_unitario_lh": self.formatar_br(consumo_medio_unitario_lh, 2),
            "consumo_idle_unitario_lh": self.formatar_br(consumo_idle_unitario_lh, 2),
            "consumo_idle_grupo_lh": self.formatar_br(consumo_idle_grupo_lh, 2),
            "litros_operacao": self.formatar_br(litros_operacao, 2),
            "litros_idle": self.formatar_br(litros_idle, 2),
            "litros_totais": self.formatar_br(litros_totais, 2),
            "custo_hora": self.formatar_br(custo_hora, 2),
            "custo_idle": self.formatar_br(custo_idle, 2),
            "custo_total": self.formatar_br(custo_total, 2),
            "autonomia_horas": self.formatar_br(autonomia_horas, 1),
            "qtd_abastecimentos": qtd_abastecimentos,
            "volume_abastecimento": self.formatar_br(volume_util_abastecimento, 0),
        }

    @classmethod
    def enriquecer_itens_comparativo(cls, lista_itens: list) -> list:
        """Adiciona média horária total e variação percentual vs. 1ª linha simulada."""
        if not lista_itens:
            return []

        base_litros = lista_itens[0]["litros_totais_num"]
        itens_enriquecidos = []

        for idx, item in enumerate(lista_itens):
            copia = dict(item)
            horas_motor = copia["horas_operacao"] + copia["horas_marcha_lenta"]
            if "consumo_medio_unitario_lh" not in copia:
                media_lh = (
                    copia["litros_totais_num"] / (copia["quantidade"] * horas_motor)
                    if (copia["quantidade"] * horas_motor) > 0
                    else copia["consumo_unitario_lh_num"]
                )
                copia["consumo_medio_unitario_lh"] = cls.formatar_br(media_lh, 2)

            if len(lista_itens) > 1:
                if idx == 0:
                    copia["comparativo_texto"] = "Linha base"
                    copia["comparativo_classe"] = "comp-base"
                else:
                    diff_l = copia["litros_totais_num"] - base_litros
                    diff_pct = (diff_l / base_litros * 100.0) if base_litros > 0 else 0.0
                    sinal = "+" if diff_l > 0 else ""
                    copia["comparativo_texto"] = (
                        f"{sinal}{cls.formatar_br(diff_l, 2)} L ({sinal}{cls.formatar_br(diff_pct, 1)}%) vs. 1ª linha"
                    )
                    copia["comparativo_classe"] = (
                        "comp-up" if diff_l > 0 else ("comp-down" if diff_l < 0 else "comp-base")
                    )
            else:
                copia["comparativo_texto"] = ""
                copia["comparativo_classe"] = ""

            itens_enriquecidos.append(copia)

        return itens_enriquecidos

    @classmethod
    def consolidar_frota(cls, lista_itens: list, produtividade_th: float = 0.0) -> dict | None:
        """Soma todos os equipamentos cadastrados na frente e calcula os totais."""
        if not lista_itens:
            return None

        total_maquinas = sum(item["quantidade"] for item in lista_itens)
        consumo_frota_lh = sum(item["consumo_grupo_lh_num"] for item in lista_itens)
        consumo_idle_frota_lh = sum(item.get("consumo_idle_grupo_lh_num", 0.0) for item in lista_itens)
        litros_operacao_totais = sum(item.get("litros_operacao_num", 0.0) for item in lista_itens)
        litros_idle_totais = sum(item.get("litros_idle_num", 0.0) for item in lista_itens)
        litros_totais = sum(item["litros_totais_num"] for item in lista_itens)
        custo_hora = sum(item["custo_hora_num"] for item in lista_itens)
        custo_idle_total = sum(item.get("custo_idle_num", 0.0) for item in lista_itens)
        custo_total = sum(item["custo_total_num"] for item in lista_itens)
        total_paradas_comboio = sum(item["qtd_abastecimentos"] * item["quantidade"] for item in lista_itens)

        percentual_idle = (litros_idle_totais / litros_totais * 100.0) if litros_totais > 0 else 0.0

        toneladas_totais = produtividade_th * max(
            (item["horas_operacao"] for item in lista_itens), default=0.0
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
            "consumo_idle_frota_lh": cls.formatar_br(consumo_idle_frota_lh, 2),
            "litros_operacao_totais": cls.formatar_br(litros_operacao_totais, 2),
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


def _processar_post_diesel(chave_lista: str, chave_prod: str, chave_preco: str, chave_horas: str) -> None:
    """Processa o envio do formulário mantendo as sessões das duas páginas totalmente isoladas."""
    lista_frota = session.get(chave_lista, [])
    acao = request.form.get("acao", "adicionar")

    if acao == "atualizar_producao":
        session[chave_prod] = _ler_float("produtividade_global", 0.0)
        return

    equipamento = request.form.get("equipamento", "").strip()
    quantidade = int(_ler_float("quantidade", 1))
    potencia_hp = _ler_float("potencia_hp", 0.0)
    fator_carga = _ler_float("fator_carga", 0.50)
    consumo_manual = _ler_float("consumo_manual", 0.0)
    horas_operacao = _ler_float("horas_operacao", 12.0)
    capacidade_tanque = _ler_float("capacidade_tanque", 600.0)
    preco_diesel = _ler_float("preco_diesel", 6.15)
    prod_form = _ler_float("producao_ton", 0.0)

    regime_rotacao = request.form.get("regime_rotacao", "normal").strip()
    horas_marcha_lenta = _ler_float("horas_marcha_lenta", 0.0)
    ar_condicionado = request.form.get("ar_condicionado") == "sim"
    consumo_idle_manual = _ler_float("consumo_idle_manual", 0.0)

    if prod_form > 0:
        session[chave_prod] = prod_form

    session[chave_preco] = preco_diesel
    session[chave_horas] = horas_operacao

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
        session[chave_lista] = lista_frota


# =====================================================================
# ROTA ORIGINAL (Mantida intacta para integração com o restante do sistema)
# =====================================================================

@diesel_bp.route("/consumo_diesel", methods=["GET", "POST"])
def consumo_diesel():
    if request.method == "POST":
        _processar_post_diesel(
            chave_lista="lista_frota_diesel",
            chave_prod="produtividade_diesel_th",
            chave_preco="ultimo_preco_diesel",
            chave_horas="ultimas_horas_diesel",
        )
        return redirect(url_for("diesel_bp.consumo_diesel"))

    lista_frota = session.get("lista_frota_diesel", [])
    produtividade_salva = session.get("produtividade_diesel_th", 0.0)
    ultimo_preco = session.get("ultimo_preco_diesel", 6.15)
    ultimas_horas = session.get("ultimas_horas_diesel", 12.0)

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


# =====================================================================
# NOVA PÁGINA: Simulador Avançado de Diesel (RPM, Marcha Lenta e Frota)
# =====================================================================

@diesel_bp.route("/simulador_diesel", methods=["GET", "POST"])
def simulador_diesel():
    if request.method == "POST":
        _processar_post_diesel(
            chave_lista="sim_diesel_lista",
            chave_prod="sim_diesel_produtividade",
            chave_preco="sim_diesel_preco",
            chave_horas="sim_diesel_horas",
        )
        return redirect(url_for("diesel_bp.simulador_diesel"))

    lista_simulador = session.get("sim_diesel_lista", [])
    produtividade_salva = session.get("sim_diesel_produtividade", 0.0)
    ultimo_preco = session.get("sim_diesel_preco", 6.15)
    ultimas_horas = session.get("sim_diesel_horas", 12.0)

    consolidado = CalculadoraConsumoDiesel.consolidar_frota(lista_simulador, produtividade_salva)
    lista_detalhada = CalculadoraConsumoDiesel.enriquecer_itens_comparativo(lista_simulador)
    preco_diesel_br = CalculadoraConsumoDiesel.formatar_br(ultimo_preco, 2)

    return render_template(
        "simulador_diesel.html",
        lista_frota=lista_detalhada,
        consolidado=consolidado,
        portes_equipamentos=PORTES_EQUIPAMENTOS,
        produtividade_th=produtividade_salva if produtividade_salva > 0 else "",
        ultimo_preco=ultimo_preco,
        preco_diesel_br=preco_diesel_br,
        ultimas_horas=ultimas_horas,
    )


@diesel_bp.route("/simulador_diesel/remover/<int:indice>", methods=["POST"])
def remover_item_simulador_diesel(indice: int):
    lista_simulador = session.get("sim_diesel_lista", [])
    if 0 <= indice < len(lista_simulador):
        lista_simulador.pop(indice)
        session["sim_diesel_lista"] = lista_simulador
    return redirect(url_for("diesel_bp.simulador_diesel"))


@diesel_bp.route("/simulador_diesel/limpar")
def limpar_simulador_diesel():
    session.pop("sim_diesel_lista", None)
    session.pop("sim_diesel_produtividade", None)
    return redirect(url_for("diesel_bp.simulador_diesel"))