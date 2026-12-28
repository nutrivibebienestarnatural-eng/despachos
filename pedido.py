from reportlab.lib.pagesizes import A4
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib import colors
rows=[("NMN - Nicotinamida Mononucleótido (60 cápsulas)","PLN1085",1),
("Melena de León pura 500 mg - Neuronal, digestivo (60 cápsulas)","PLN1077",1),
("Hongos Adaptógenos - Anti estrés (60 cápsulas)","PLN1053",1),
("Ashwagandha concentrada 5:1 - Estrés, Insomnio, Fatiga (60 cápsulas)","PLN1011",1),
("Cúrcuma Activada con Jengibre (60 cápsulas)","PLN1038",2),
("Omega 3 (60 cápsulas)","PLN1086",1),
("Bisglicinato de Magnesio 500 mg (60 cápsulas)","",1),
("Resveratrol (60 cápsulas)","",1)]
s=getSampleStyleSheet()
d=SimpleDocTemplate("Pedido_Consolidado.pdf",pagesize=A4,topMargin=40)
data=[["Producto","SKU","Cant."]]+[[Paragraph(a,s["Normal"]),b,c] for a,b,c in rows]+[["Total","",sum(r[2] for r in rows)]]
t=Table(data,colWidths=[330,80,50])
t.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,0),colors.HexColor("#2e5e4e")),("TEXTCOLOR",(0,0),(-1,0),colors.white),
("GRID",(0,0),(-1,-1),.5,colors.grey),("FONTNAME",(0,-1),(-1,-1),"Helvetica-Bold"),("ALIGN",(2,0),(2,-1),"CENTER"),("VALIGN",(0,0),(-1,-1),"MIDDLE")]))
d.build([Paragraph("Pedido consolidado",s["Title"]),Paragraph("Órdenes #4880 y #4881 - 05/10/2026",s["Normal"]),Spacer(1,16),t])
