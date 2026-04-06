from textx import metamodel_from_file, TextXSyntaxError, TextXSemanticError
from datetime import datetime
from contextlib import redirect_stdout
import io
import os
import sys


GRAMMAR_FILE = "promo.tx"
MODEL_FILE = "input.promo"
BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def _resolve_path(path):
    """
    Resuelve rutas relativas tomando como base la carpeta de main.py.
    """
    return path if os.path.isabs(path) else os.path.join(BASE_DIR, path)


def parse_date(date_string):
    """
    Convierte una fecha a objeto datetime.date.
    Formatos soportados:
    - YYYY-MM-DD
    - D MonthName YYYY (ej. 1 May 2026)
    """
    date_text = str(date_string).strip()
    for fmt in ("%Y-%m-%d", "%d %B %Y"):
        try:
            return datetime.strptime(date_text, fmt).date()
        except ValueError:
            continue
    raise ValueError(
        f"Invalid date format: {date_string}. Expected YYYY-MM-DD or D MonthName YYYY."
    )


def calculate_discounted_price(base_price, discount_type, discount_value):
    """
    Calcula el precio final según el tipo de descuento.
    """
    if discount_type == "percentage":
        final_price = base_price - (base_price * discount_value / 100)
    elif discount_type in ("fixed_amount", "fixed"):
        final_price = base_price - discount_value
    else:
        final_price = base_price

    if final_price < 0:
        final_price = 0.0

    return round(final_price, 2)


def get_product_id_from_ref(pref):
    """
    Obtiene el ID de producto desde una referencia (objeto Product o string).
    """
    raw_product = getattr(pref, "product", None)
    if raw_product is None:
        return ""
    if hasattr(raw_product, "name"):
        return raw_product.name
    return str(raw_product).strip().strip('"')


def validate_unique_ids(model):
    """
    Valida que no existan IDs repetidos en calendarios, campañas,
    descuentos y vigencias.
    """
    errors = []

    calendar_ids = set()
    campaign_ids = set()
    discount_ids = set()
    vigencia_ids = set()
    product_ids = set()

    for product in getattr(model, "products", []):
        if product.name in product_ids:
            errors.append(f"Duplicate product ID found: {product.name}")
        else:
            product_ids.add(product.name)

    for calendar in getattr(model, "calendars", []):
        if calendar.id in calendar_ids:
            errors.append(f"Duplicate calendar ID found: {calendar.id}")
        else:
            calendar_ids.add(calendar.id)

        for campaign in getattr(calendar, "campaigns", []):
            if campaign.id in campaign_ids:
                errors.append(f"Duplicate campaign ID found: {campaign.id}")
            else:
                campaign_ids.add(campaign.id)

            for discount in getattr(campaign, "discounts", []):
                if discount.id in discount_ids:
                    errors.append(f"Duplicate discount ID found: {discount.id}")
                else:
                    discount_ids.add(discount.id)

                for vigencia in getattr(discount, "vigencias", []):
                    # Vigencia ID is optional in the current grammar.
                    if hasattr(vigencia, "id"):
                        if vigencia.id in vigencia_ids:
                            errors.append(f"Duplicate vigencia ID found: {vigencia.id}")
                        else:
                            vigencia_ids.add(vigencia.id)

    return errors


def validate_products(model):
    """
    Valida datos básicos de productos.
    """
    errors = []

    for product in getattr(model, "products", []):
        if not product.displayName or not str(product.displayName).strip():
            errors.append(f"Product '{product.name}' must have a valid display name.")

        if not product.category or not str(product.category).strip():
            errors.append(f"Product '{product.name}' must have a valid category.")

        if product.basePrice < 0:
            errors.append(f"Product '{product.name}' cannot have a negative base price.")

    return errors


def validate_calendars(model):
    """
    Valida reglas de calendarios y campañas.
    """
    errors = []

    for calendar in getattr(model, "calendars", []):
        if calendar.year < 2000 or calendar.year > 2100:
            errors.append(f"Calendar {calendar.id} has an invalid year: {calendar.year}")

        if len(getattr(calendar, "campaigns", [])) == 0:
            errors.append(f"Calendar {calendar.id} must contain at least one campaign.")

        for campaign in getattr(calendar, "campaigns", []):
            if not campaign.name or not str(campaign.name).strip():
                errors.append(f"Campaign ID {campaign.id} must have a name.")

            if len(getattr(campaign, "discounts", [])) == 0:
                errors.append(f"Campaign '{campaign.name}' must contain at least one discount.")

    return errors


def validate_discounts(model):
    """
    Valida reglas de negocio sobre descuentos.
    """
    errors = []

    for calendar in getattr(model, "calendars", []):
        for campaign in getattr(calendar, "campaigns", []):
            for discount in getattr(campaign, "discounts", []):
                if discount.value <= 0:
                    errors.append(
                        f"Discount {discount.id} in campaign '{campaign.name}' must have a value greater than 0."
                    )

                if discount.type == "percentage" and discount.value > 100:
                    errors.append(
                        f"Discount {discount.id} in campaign '{campaign.name}' cannot exceed 100%."
                    )

                if discount.type in ("fixed_amount", "fixed") and discount.value < 0:
                    errors.append(
                        f"Discount {discount.id} in campaign '{campaign.name}' cannot have a negative fixed amount."
                    )

                if len(getattr(discount, "vigencias", [])) == 0:
                    errors.append(
                        f"Discount {discount.id} in campaign '{campaign.name}' must contain at least one vigencia."
                    )

                if len(getattr(discount, "products", [])) == 0:
                    errors.append(
                        f"Discount {discount.id} in campaign '{campaign.name}' must apply to at least one product."
                    )

    return errors


def validate_vigencias(model):
    """
    Valida fechas y vigencias.
    """
    errors = []

    valid_recurrences = {"daily", "weekly", "biweekly", "monthly", "annually"}

    for calendar in getattr(model, "calendars", []):
        for campaign in getattr(calendar, "campaigns", []):
            for discount in getattr(campaign, "discounts", []):
                for idx, vigencia in enumerate(getattr(discount, "vigencias", []), start=1):
                    vigencia_label = getattr(vigencia, "id", f"#{idx}")
                    try:
                        start_date = parse_date(vigencia.start)
                        end_date = parse_date(vigencia.end)

                        if start_date > end_date:
                            errors.append(
                                f"Vigencia {vigencia_label} in discount {discount.id} has start date after end date."
                            )

                        if start_date.year != calendar.year or end_date.year != calendar.year:
                            errors.append(
                                f"Vigencia {vigencia_label} in discount {discount.id} does not match calendar year {calendar.year}."
                            )

                    except ValueError as e:
                        errors.append(str(e))

                    recurrence = getattr(vigencia, "recurrence", None)
                    if recurrence is not None and recurrence not in valid_recurrences:
                        errors.append(
                            f"Vigencia {vigencia_label} in discount {discount.id} has invalid recurrence '{recurrence}'."
                        )

    return errors


def validate_overlapping_discounts(model):
    """
    Valida si un mismo producto tiene descuentos activos del mismo tipo
    con fechas que se traslapan.
    """
    errors = []

    product_discount_map = {}

    for calendar in getattr(model, "calendars", []):
        for campaign in getattr(calendar, "campaigns", []):
            for discount in getattr(campaign, "discounts", []):
                if str(discount.active) != "true":
                    continue

                for pref in getattr(discount, "products", []):
                    product_id = get_product_id_from_ref(pref)
                    if not product_id:
                        continue

                    for vigencia in getattr(discount, "vigencias", []):
                        try:
                            start_date = parse_date(vigencia.start)
                            end_date = parse_date(vigencia.end)
                        except ValueError:
                            continue

                        entry = {
                            "campaign_name": campaign.name,
                            "discount_id": discount.id,
                            "discount_type": discount.type,
                            "start": start_date,
                            "end": end_date,
                        }

                        if product_id not in product_discount_map:
                            product_discount_map[product_id] = []

                        product_discount_map[product_id].append(entry)

    for product_id, entries in product_discount_map.items():
        for i in range(len(entries)):
            for j in range(i + 1, len(entries)):
                a = entries[i]
                b = entries[j]

                overlaps = a["start"] <= b["end"] and b["start"] <= a["end"]

                if overlaps and a["discount_type"] == b["discount_type"]:
                    errors.append(
                        f"Product '{product_id}' has overlapping active discounts of type "
                        f"'{a['discount_type']}' between campaigns '{a['campaign_name']}' "
                        f"and '{b['campaign_name']}'."
                    )

    return errors


def run_all_validations(model):
    """
    Ejecuta todas las validaciones semánticas.
    """
    errors = []
    errors.extend(validate_unique_ids(model))
    errors.extend(validate_products(model))
    errors.extend(validate_calendars(model))
    errors.extend(validate_discounts(model))
    errors.extend(validate_vigencias(model))
    errors.extend(validate_overlapping_discounts(model))
    return errors


def print_model_summary(model):
    """
    Imprime un resumen general del modelo cargado.
    """
    print("\n" + "=" * 60)
    print("PROMOTIONAL DSL MODEL SUMMARY")
    print("=" * 60)

    print(f"Total products: {len(getattr(model, 'products', []))}")
    print(f"Total calendars: {len(getattr(model, 'calendars', []))}")

    total_campaigns = sum(len(getattr(c, "campaigns", [])) for c in getattr(model, "calendars", []))
    total_discounts = sum(
        len(getattr(cp, "discounts", []))
        for c in getattr(model, "calendars", [])
        for cp in getattr(c, "campaigns", [])
    )
    total_vigencias = sum(
        len(getattr(d, "vigencias", []))
        for c in getattr(model, "calendars", [])
        for cp in getattr(c, "campaigns", [])
        for d in getattr(cp, "discounts", [])
    )

    print(f"Total campaigns: {total_campaigns}")
    print(f"Total discounts: {total_discounts}")
    print(f"Total vigencias: {total_vigencias}")
    print("=" * 60)


def print_detailed_report(model):
    """
    Imprime un reporte detallado del contenido del DSL.
    """
    for calendar in getattr(model, "calendars", []):
        print(f"\nCalendar ID: {calendar.id}")
        print(f"Year: {calendar.year}")

        for campaign in getattr(calendar, "campaigns", []):
            print(f"\n  Campaign: {campaign.name}")
            print(f"  Campaign ID: {campaign.id}")

            if hasattr(campaign, "description") and campaign.description:
                print(f"  Description: {campaign.description}")

            for discount in getattr(campaign, "discounts", []):
                print(f"\n    Discount ID: {discount.id}")
                print(f"    Type: {discount.type}")
                print(f"    Value: {discount.value}")
                print(f"    Active: {discount.active}")

                if hasattr(discount, "description") and discount.description:
                    print(f"    Description: {discount.description}")

                print("    Vigencias:")
                for idx, vigencia in enumerate(getattr(discount, "vigencias", []), start=1):
                    vigencia_label = getattr(vigencia, "id", f"#{idx}")
                    print(f"      - Vigencia ID: {vigencia_label}")
                    print(f"        Start: {vigencia.start}")
                    print(f"        End: {vigencia.end}")
                    if hasattr(vigencia, "recurrence") and vigencia.recurrence:
                        print(f"        Recurrence: {vigencia.recurrence}")

                print("    Products with final prices:")
                for pref in getattr(discount, "products", []):
                    product_ref = getattr(pref, "product", None)
                    if hasattr(product_ref, "basePrice"):
                        final_price = calculate_discounted_price(
                            product_ref.basePrice, discount.type, discount.value
                        )
                        print(f"      - Product ID: {product_ref.name}")
                        print(f"        Name: {product_ref.displayName}")
                        print(f"        Category: {product_ref.category}")
                        print(f"        Base price: {product_ref.basePrice}")
                        print(f"        Final price: {final_price}")
                    else:
                        print(f"      - Product reference: {get_product_id_from_ref(pref)}")


def build_execution_output(model):
    """
    Construye el reporte final en texto para CLI o API.
    """
    buffer = io.StringIO()
    with redirect_stdout(buffer):
        print_model_summary(model)
        print_detailed_report(model)
    return buffer.getvalue()


def build_preview_from_model(model):
    """
    Construye una estructura JSON para el preview del frontend.
    """
    calendars = []
    total_campaigns = 0
    total_discounts = 0
    total_vigencias = 0

    for calendar in getattr(model, "calendars", []):
        campaigns = []
        for campaign in getattr(calendar, "campaigns", []):
            discounts = []
            for discount in getattr(campaign, "discounts", []):
                vigencias = [
                    {
                        "start": getattr(v, "start", ""),
                        "end": getattr(v, "end", ""),
                        "recurrence": getattr(v, "recurrence", None),
                    }
                    for v in getattr(discount, "vigencias", [])
                ]
                product_refs = [
                    get_product_id_from_ref(pref)
                    for pref in getattr(discount, "products", [])
                ]
                product_refs = [p for p in product_refs if p]

                discounts.append(
                    {
                        "id": discount.id,
                        "type": discount.type,
                        "value": discount.value,
                        "active": str(discount.active) == "true",
                        "vigencia": vigencias[0] if vigencias else None,
                        "vigencias": vigencias,
                        "products": product_refs,
                    }
                )

            campaigns.append(
                {
                    "id": campaign.id,
                    "name": campaign.name,
                    "discounts": discounts,
                }
            )

            total_discounts += len(discounts)
            total_vigencias += sum(len(d["vigencias"]) for d in discounts)

        calendars.append(
            {
                "id": calendar.id,
                "year": calendar.year,
                "campaigns": campaigns,
            }
        )
        total_campaigns += len(campaigns)

    return {
        "calendars": calendars,
        "totals": {
            "products": len(getattr(model, "products", [])),
            "calendars": len(calendars),
            "campaigns": total_campaigns,
            "discounts": total_discounts,
            "vigencias": total_vigencias,
        },
    }


def run_dsl_from_string(dsl_code, grammar_file=GRAMMAR_FILE):
    """
    Ejecuta el DSL desde un string y retorna un resultado serializable.
    """
    try:
        if not dsl_code or not str(dsl_code).strip():
            return {
                "success": False,
                "errors": ["DSL input is empty."],
                "output": "",
                "preview": None,
            }

        grammar_path = _resolve_path(grammar_file)
        mm = metamodel_from_file(grammar_path)
        model = mm.model_from_str(dsl_code)
        preview = build_preview_from_model(model)

        errors = run_all_validations(model)
        if errors:
            return {
                "success": False,
                "errors": errors,
                "output": "",
                "preview": preview,
            }

        return {
            "success": True,
            "errors": [],
            "output": build_execution_output(model),
            "preview": preview,
        }

    except FileNotFoundError as e:
        return {
            "success": False,
            "errors": [f"File error: {e}"],
            "output": "",
            "preview": None,
        }
    except TextXSyntaxError as e:
        return {
            "success": False,
            "errors": [f"Syntax error: {e}"],
            "output": "",
            "preview": None,
        }
    except TextXSemanticError as e:
        return {
            "success": False,
            "errors": [f"textX semantic error: {e}"],
            "output": "",
            "preview": None,
        }
    except Exception as e:
        return {
            "success": False,
            "errors": [f"Unexpected error: {e}"],
            "output": "",
            "preview": None,
        }


def run_dsl_from_file(model_file=MODEL_FILE, grammar_file=GRAMMAR_FILE):
    """
    Ejecuta el DSL leyendo el archivo de entrada y delega a run_dsl_from_string.
    """
    model_path = _resolve_path(model_file)
    with open(model_path, "r", encoding="utf-8") as f:
        dsl_code = f.read()
    return run_dsl_from_string(dsl_code, grammar_file=grammar_file)


def main():
    """
    Punto principal de ejecución del DSL.
    """
    try:
        print("Parsing DSL input file...")
        result = run_dsl_from_file(MODEL_FILE, GRAMMAR_FILE)

        if not result["success"]:
            print("\n" + "=" * 60)
            print("SEMANTIC VALIDATION ERRORS")
            print("=" * 60)
            for i, error in enumerate(result["errors"], start=1):
                print(f"{i}. {error}")

            print("\nModel contains errors. Fix them before proceeding.")
            sys.exit(1)

        print("\nNo semantic errors found. DSL executed successfully.")
        print(result["output"])

    except FileNotFoundError as e:
        print(f"\nFile error: {e}")
        print("Make sure promo.tx and input.promo exist in the same folder as main.py.")
        sys.exit(1)

    except TextXSyntaxError as e:
        print("\nSyntax error while parsing the DSL file.")
        print(e)
        sys.exit(1)

    except TextXSemanticError as e:
        print("\nSemantic error detected by textX.")
        print(e)
        sys.exit(1)

    except Exception as e:
        print("\nUnexpected error:")
        print(e)
        sys.exit(1)


if __name__ == "__main__":
    main()

