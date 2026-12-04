"""Pix "copia e cola" (BR Code estático): chave, valor, mensagem e identificador já preenchidos.

Segue o padrão do Banco Central (EMV): campos TLV (id + tamanho + valor) terminados por um CRC16.
O texto vira QR code ou é colado no app do banco ("Pix copia e cola"). O pagador só confere e confirma.
"""
import re
import unicodedata


def _tlv(campo: str, valor: str) -> str:
    return f"{campo}{len(valor):02d}{valor}"


def crc16(texto: str) -> str:
    """CRC16-CCITT (polinômio 0x1021, início 0xFFFF), 4 dígitos hexadecimais em maiúsculas."""
    crc = 0xFFFF
    for byte in texto.encode("ascii"):
        crc ^= byte << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) & 0xFFFF if crc & 0x8000 else (crc << 1) & 0xFFFF
    return f"{crc:04X}"


def ascii_limpo(texto: str, maximo: int, maiusculas: bool = False) -> str:
    """O BR Code só aceita ASCII imprimível: tira acentos e caracteres estranhos e corta no tamanho."""
    s = unicodedata.normalize("NFKD", texto or "").encode("ascii", "ignore").decode("ascii")
    s = re.sub(r"[^\x20-\x7E]", "", s).strip()
    return (s.upper() if maiusculas else s)[:maximo].strip()


def txid_valido(texto: str) -> str:
    """Identificador da cobrança: só letras e números, de 1 a 25 caracteres ('***' = sem identificador)."""
    s = re.sub(r"[^A-Za-z0-9]", "", texto)[:25]
    return s or "***"


def brcode(chave: str, nome: str, cidade: str, valor_centavos: int | None = None, txid: str = "***", mensagem: str | None = None) -> str:
    chave = chave.strip()
    if not chave or len(chave) > 77:
        raise ValueError("Chave Pix inválida")
    conta = _tlv("00", "br.gov.bcb.pix") + _tlv("01", chave)
    if mensagem:
        # o campo 26 inteiro tem no máximo 99 caracteres; a mensagem usa o que sobrar
        sobra = 99 - len(conta) - 4
        msg = ascii_limpo(mensagem, max(sobra, 0))
        if msg:
            conta += _tlv("02", msg)
    corpo = _tlv("00", "01") + _tlv("01", "11") + _tlv("26", conta) + _tlv("52", "0000") + _tlv("53", "986")
    if valor_centavos and valor_centavos > 0:
        corpo += _tlv("54", f"{valor_centavos / 100:.2f}")
    corpo += _tlv("58", "BR") + _tlv("59", ascii_limpo(nome, 25, True) or "RECEBEDOR")
    corpo += _tlv("60", ascii_limpo(cidade, 15, True) or "BRASIL") + _tlv("62", _tlv("05", txid_valido(txid)))
    corpo += "6304"
    return corpo + crc16(corpo)


def ler_brcode(codigo: str) -> dict:
    """Decodifica um BR Code (para conferir/testar): devolve os campos de nível 1 e se o CRC confere."""
    campos, i = {}, 0
    while i < len(codigo):
        campo, tamanho = codigo[i:i + 2], int(codigo[i + 2:i + 4])
        campos[campo] = codigo[i + 4:i + 4 + tamanho]
        i += 4 + tamanho
    return {"campos": campos, "crc_ok": codigo[-4:] == crc16(codigo[:-4])}
