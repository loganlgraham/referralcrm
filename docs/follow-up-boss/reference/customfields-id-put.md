Source: https://docs.followupboss.com/reference/customfields-id-put

---
updatedAt: 2026-11-10T14:09:41.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /customFields/:id

Update a custom field.

> 🚧 Restricted Access
>
> This endpoint is accessible to account owners only.

> 📘 Field Type
>
> You cannot change the `type` of a field after it has been created. You will need to delete, then recreate the field.

# OpenAPI definition

```json
{
  "openapi": "3.1.0",
  "info": {
    "title": "api-settings",
    "version": "1.0"
  },
  "servers": [
    {
      "url": "https://api.followupboss.com/v1"
    }
  ],
  "components": {
    "securitySchemes": {
      "sec0": {
        "type": "http",
        "scheme": "basic"
      }
    }
  },
  "security": [
    {
      "sec0": []
    }
  ],
  "paths": {
    "/customFields/{id}": {
      "put": {
        "summary": "/customFields/:id",
        "description": "Update a custom field.",
        "operationId": "customfields-id-put",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of the custom field.",
            "schema": {
              "type": "integer",
              "format": "int32"
            },
            "required": true
          }
        ],
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "properties": {
                  "label": {
                    "type": "string",
                    "description": "The user-friendly name of the custom field (e.g., \"Anniversary\")."
                  },
                  "choices": {
                    "type": "array",
                    "description": "Array of options related to a custom field of type `dropdown`.",
                    "items": {
                      "type": "string"
                    }
                  },
                  "isRecurring": {
                    "type": "boolean",
                    "description": "Sets whether a date field occurs every year (e.g., birthdays, anniversaries, etc.). (Note: This is only set and returned for `date` custom fields.)",
                    "default": false
                  },
                  "hideIfEmpty": {
                    "type": "boolean",
                    "description": "When viewing a person, we will hide this field if it is empty.",
                    "default": false
                  },
                  "orderWeight": {
                    "type": "integer",
                    "description": "A weighted integer for the field to assign values for custom sorting.",
                    "default": 0,
                    "format": "int32"
                  },
                  "dropdownChoiceMap": {
                    "type": "array",
                    "description": "An optional mapping that points previous dropdown choices (keys) to their new positions (values). This is used to track when options get moved or renamed. If items are missing from the keys, they will be removed. If the mapping is not supplied, then this endpoint will try to determine if items have been moved or renamed on its own.",
                    "default": [
                      null
                    ],
                    "items": {
                      "type": "integer",
                      "format": "int32"
                    }
                  }
                }
              }
            }
          }
        },
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"id\": 2,\n  \"label\": \"Birthday\",\n  \"name\": \"customBirthday\",\n  \"type\": \"date\",\n  \"isRecurring\": false\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 2,
                      "default": 0
                    },
                    "label": {
                      "type": "string",
                      "example": "Birthday"
                    },
                    "name": {
                      "type": "string",
                      "example": "customBirthday"
                    },
                    "type": {
                      "type": "string",
                      "example": "date"
                    },
                    "isRecurring": {
                      "type": "boolean",
                      "example": false,
                      "default": true
                    }
                  }
                }
              }
            }
          }
        },
        "x-readme": {
          "code-samples": [
            {
              "language": "text",
              "code": "{\n  \"label\": \"Birthday\",\n  \"type\": \"date\",\n  \"isRecurring\": false\n}"
            }
          ],
          "samples-languages": [
            "text"
          ]
        }
      }
    }
  },
  "x-readme": {
    "headers": [],
    "explorer-enabled": true,
    "proxy-enabled": true
  },
  "x-readme-fauxas": true
}
```
