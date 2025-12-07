import csv, random, argparse, unicodedata, os

NOMBRES = [
    "Carla","María","Elena","Paula","Lucía","Verónica","Patricia","Ana","Claudia","Gabriela",
    "Javier","Andrés","Marco","Héctor","Rubén","Sergio","Esteban","Roberto","Felipe","Oscar",
    "Daniel","Rafael","Gustavo","Alberto","Bruno","Ignacio","Ricardo","Pablo","Fabián","Mauricio"
]
APELLIDOS = [
    "Pérez","García","Martínez","Rodríguez","López","González","Fernández","Sánchez","Ramírez","Torres",
    "Flores","Vargas","Castro","Rojas","Mendoza","Silva","Cruz","Morales","Ortiz","Guerrero",
    "Suárez","Navarro","Reyes","Medina","Ramos","Aguilar","Salazar","Campos","Ibarra","Chávez"
]

HEADERS = ["nombre","email","rol","ci","password"]  # sin curso

def norm_email_part(s: str) -> str:
    s = s.lower()
    s = unicodedata.normalize("NFD", s)
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    out, last_dot = [], False
    for ch in s:
        if "a" <= ch <= "z" or ch.isdigit():
            out.append(ch); last_dot = False
        else:
            if not last_dot:
                out.append("."); last_dot = True
    ss = "".join(out).strip(".")
    while ".." in ss:
        ss = ss.replace("..", ".")
    return ss

def build_password(nombre, apellido):
    return f"{nombre.capitalize()}.{apellido.capitalize()}2025!"

def make_rows(n: int, domain: str):
    used_emails = set()
    rows = []
    for _ in range(n):
        nmb = random.choice(NOMBRES)
        apl = random.choice(APELLIDOS)
        nombre = f"{nmb} {apl}"
        base = f"{norm_email_part(nmb)}.{norm_email_part(apl)}@{domain}"
        email = base
        i = 1
        while email in used_emails:
            email = base.replace("@", f".{i}@")
            i += 1
        used_emails.add(email)
        ci = str(random.randint(1000000, 9999999))
        password = build_password(nmb, apl)
        rows.append([nombre, email, "orientador", ci, password])
    return rows

def save_csv(path: str, rows):
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(HEADERS)
        w.writerows(rows)

def save_xlsx(path: str, rows):
    from openpyxl import Workbook
    from openpyxl.styles import Font
    wb = Workbook()
    ws = wb.active
    ws.title = "orientadores"
    ws.append(HEADERS)
    for cell in ws[1]:
        cell.font = Font(bold=True)
    for r in rows:
        ws.append(r)
    widths = [22, 30, 14, 14, 20]
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[chr(64+i)].width = w
    wb.save(path)

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--n", type=int, default=10, help="Cantidad de orientadores")
    p.add_argument("--domain", type=str, default="colegio.edu", help="Dominio de email")
    p.add_argument("--xlsx", type=str, default="orientadores.xlsx", help="Archivo XLSX de salida")
    p.add_argument("--csv", type=str, default=None, help="(Opcional) además generar CSV")
    args = p.parse_args()

    rows = make_rows(args.n, args.domain)

    xlsx_out = os.path.abspath(args.xlsx)
    try:
        save_xlsx(xlsx_out, rows)
        print(f"✔ XLSX -> {xlsx_out}  ({len(rows)} filas)")
    except Exception as e:
        print(f"⚠ No se pudo escribir XLSX ({e}). Generando CSV de respaldo…")
        csv_fallback = args.csv or os.path.splitext(xlsx_out)[0] + ".csv"
        save_csv(csv_fallback, rows)
        print(f"✔ CSV -> {csv_fallback}  ({len(rows)} filas)")

    if args.csv:
        csv_out = os.path.abspath(args.csv)
        save_csv(csv_out, rows)
        print(f"✔ CSV extra -> {csv_out}")

if __name__ == "__main__":
    main()
