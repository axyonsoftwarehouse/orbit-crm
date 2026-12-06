import { getTranslations } from "next-intl/server"
import {
  CUSTOM_FIELD_ENTITIES,
  CUSTOM_FIELD_TYPES,
  type CustomFieldEntity,
  type CustomFieldType,
} from "@/lib/constants"
import type { CustomFieldDefinition } from "@/server/queries/custom-fields"
import { CustomFieldFormDialog } from "./custom-field-form-dialog"
import { DeleteCustomFieldButton } from "./delete-custom-field-button"

export async function CustomFieldsSection({
  definitions,
}: {
  definitions: CustomFieldDefinition[]
}) {
  const [t, tc] = await Promise.all([
    getTranslations("settings.customFields"),
    getTranslations("common"),
  ])

  return (
    <div className="space-y-6">
      {(Object.keys(CUSTOM_FIELD_ENTITIES) as CustomFieldEntity[]).map(
        (entity) => {
          const items = definitions.filter(
            (definition) => definition.entity_type === entity,
          )
          return (
            <div key={entity} className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-heading text-sm font-semibold">
                  {t(`entities.${entity}`)}
                  <span className="text-muted-foreground ml-2 text-xs font-normal">
                    {items.length}
                  </span>
                </h2>
                <CustomFieldFormDialog entityType={entity} label={t("new")} />
              </div>

              {items.length === 0 ? (
                <p className="text-muted-foreground rounded-xl border border-dashed px-4 py-3 text-xs">
                  {t("empty")}
                </p>
              ) : (
                <ul className="divide-y rounded-2xl border">
                  {items.map((field) => (
                    <li
                      key={field.id}
                      className="flex items-center justify-between px-4 py-3"
                    >
                      <div>
                        <p className="text-sm">
                          {field.label}
                          {field.required ? (
                            <span className="text-destructive"> *</span>
                          ) : null}
                        </p>
                        <p className="text-muted-foreground text-xs">
                          {field.field_type in CUSTOM_FIELD_TYPES
                            ? t(`types.${field.field_type as CustomFieldType}`)
                            : field.field_type}{" "}
                          · {field.key}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <CustomFieldFormDialog
                          entityType={entity}
                          field={field}
                          label={tc("edit")}
                        />
                        <DeleteCustomFieldButton
                          id={field.id}
                          label={field.label}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        },
      )}
    </div>
  )
}
