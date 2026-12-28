from reportlab.pdfgen import canvas
from reportlab.lib.units import mm
from reportlab.pdfbase.pdfmetrics import stringWidth
W, H = 100*mm, 150*mm
c = canvas.Canvas("etiqueta-disculpas-10x15.pdf", pagesize=(W, H))
c.setLineWidth(1.5); c.rect(4*mm, 4*mm, W-8*mm, H-8*mm)

def centered(text, y, font, size):
    c.setFont(font, size); c.drawCentredString(W/2, y, text)

def para(text, y, font="Helvetica", size=13, lead=17, maxw=80*mm):
    c.setFont(font, size); line = ""; lines = []
    for w in text.split():
        t = (line+" "+w).strip()
        if stringWidth(t, font, size) <= maxw: line = t
        else: lines.append(line); line = w
    lines.append(line)
    for l in lines:
        c.drawCentredString(W/2, y, l); y -= lead
    return y

centered("¡DISCULPAS!", H-22*mm, "Helvetica-Bold", 28)
c.line(15*mm, H-28*mm, W-15*mm, H-28*mm)
y = H-40*mm
y = para("Te pedimos disculpas: en tu pedido falta un GLUCONATO.", y, "Helvetica-Bold", 14, 18)
y -= 5*mm
y = para("Nos quedamos sin stock, pero mañana lo estamos reponiendo y te lo enviamos.", y)
y -= 5*mm
y = para("Como obsequio, te enviamos una CREATINA.", y, "Helvetica-Bold", 14, 18)
y -= 5*mm
y = para("Por favor, comunicate para coordinar la entrega del BISGLICINATO que te falta:", y)
y -= 4*mm
c.setLineWidth(1); c.roundRect(12*mm, y-14*mm, W-24*mm, 16*mm, 3*mm)
centered("3571542025", y-9*mm, "Helvetica-Bold", 24)
centered("¡Gracias por tu paciencia!", 14*mm, "Helvetica-Oblique", 12)
c.save()
