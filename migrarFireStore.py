import firebase_admin
from firebase_admin import credentials, firestore

# 1. Inicializar origen y destino
cred_origen = credentials.Certificate("proyectocontable-c488b-firebase-adminsdk-fbsvc-b0ef709d17.json")
cred_destino = credentials.Certificate("despachocontable-8ad6a-firebase-adminsdk-fbsvc-66e440c0b3.json")

app_origen = firebase_admin.initialize_app(cred_origen, name="origen")
app_destino = firebase_admin.initialize_app(cred_destino, name="destino")

# Si usas una base con nombre distinto a "(default)", pasa database_id="nombre_bd"
db_origen = firestore.client(app=app_origen)
db_destino = firestore.client(app=app_destino)

BATCH_LIMIT = 400  # Firestore permite hasta 500 operaciones por batch


def copiar_coleccion(col_ref_origen, col_ref_destino):
    batch = db_destino.batch()
    operaciones = 0

    for doc in col_ref_origen.stream():
        doc_destino = col_ref_destino.document(doc.id)
        batch.set(doc_destino, doc.to_dict())
        operaciones += 1

        if operaciones >= BATCH_LIMIT:
            batch.commit()
            batch = db_destino.batch()
            operaciones = 0

        # Copiar subcolecciones de este documento
        for subcol_origen in doc.reference.collections():
            subcol_destino = doc_destino.collection(subcol_origen.id)
            copiar_coleccion(subcol_origen, subcol_destino)

    if operaciones > 0:
        batch.commit()


def migrar_todo(colecciones=None):
    # Si no pasas lista de colecciones, toma todas las raíz del origen
    cols = colecciones or [c.id for c in db_origen.collections()]
    for nombre_col in cols:
        print(f"Copiando colección: {nombre_col}...")
        copiar_coleccion(db_origen.collection(nombre_col), db_destino.collection(nombre_col))
    print("Migración completada.")


if __name__ == "__main__":
    # Puedes pasar ["usuarios", "clientes"] o dejar None para copiar todas las colecciones raíz
    migrar_todo(colecciones=None)