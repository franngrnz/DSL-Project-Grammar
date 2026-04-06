# PromoScript DSL Project

Este repositorio integra un runtime DSL en Python con un editor web local basado en React y Monaco.

## Estructura del proyecto

Raíz del proyecto:
- `main.py` — runtime CLI que parsea y valida el DSL usando `textX`.
- `promo.tx` — gramática del lenguaje promocional.
- `input.promo` — ejemplo de entrada DSL.
- `dsl_api.py` — servicio Flask que expone el endpoint `/run-dsl` para ejecutar código DSL desde un cliente.
- `requirements.txt` — dependencias Python.

IDE web:
- `promoscript-ide (2)/promoscript-ide/` — aplicación React con Vite.
- `promoscript-ide (2)/promoscript-ide/src/` — código fuente del editor.
- `promoscript-ide (2)/promoscript-ide/package.json` — configuración de dependencias y scripts.

## Qué hace cada componente

- `main.py`:
  - carga la gramática desde `promo.tx`.
  - parsea el DSL desde `input.promo`.
  - ejecuta validaciones de modelo y muestra un reporte de campañas, descuentos y productos.
  - tiene funciones reutilizables para crear un preview JSON y para ejecutar el DSL desde strings.

- `dsl_api.py`:
  - arranca un servidor Flask en `http://127.0.0.1:5000`.
  - acepta POST a `/run-dsl` con JSON `{ "code": "...DSL..." }`.
  - retorna el resultado de la ejecución y las validaciones.

- `promoscript-ide (2)/promoscript-ide/`:
  - editor web para editar y ejecutar el DSL desde el navegador.
  - utiliza `@monaco-editor/react`, `react`, `react-dom`, `vite`.

## Requisitos

- Python 3.x
- Node.js + npm
- Paquetes Python:
  - `textx`
  - `flask`

Instalación de dependencias Python:

```powershell
pip install -r requirements.txt
```

Instalación de dependencias del IDE:

```powershell
cd "promoscript-ide (2)\promoscript-ide"
npm install
```

## Ejecutar el runtime DSL

Desde la raíz del proyecto:

```powershell
python main.py
```

Si `input.promo` es válido, verá un resumen y un reporte detallado.

## Ejecutar la API Flask

Desde la raíz del proyecto:

```powershell
python dsl_api.py
```

Luego puede enviar POST a `http://127.0.0.1:5000/run-dsl` con un payload JSON:

```json
{ "code": "...DSL aquí..." }
```

## Ejecutar el editor web

Desde la carpeta del IDE:

```powershell
cd "promoscript-ide (2)\promoscript-ide"
npm run dev
```

Después abra el URL que indique Vite (normalmente `http://localhost:5173`).

## Archivos clave

- `promo.tx` — gramática del lenguaje promocional.
- `input.promo` — ejemplo de definición de productos, calendario, campañas y descuentos.
- `main.py` — motor principal de parseo, validación y reporte.
- `dsl_api.py` — API REST ligera para ejecutar el DSL.
- `requirements.txt` — dependencias Python.
- `promoscript-ide (2)/promoscript-ide/package.json` — configuración del editor web.

## Consejos

- Edita `input.promo` para probar nuevas campañas y descuentos.
- Si actualizas la gramática, revisa `promo.tx` primero.
- El IDE puede integrarse con `dsl_api.py` para ejecutar código DSL desde el navegador.
