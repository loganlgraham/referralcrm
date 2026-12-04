Source: https://docs.followupboss.com/reference/customfields-post

---
updatedAt: 2026-11-10T14:09:40.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /customFields

Create a custom field.

> 🚧 Restricted Access
>
> This endpoint is accessible to account owners only.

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
    "/customFields": {
      "post": {
        "summary": "/customFields",
        "description": "Create a custom field.",
        "operationId": "customfields-post",
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "required": [
                  "label",
                  "type"
                ],
                "properties": {
                  "label": {
                    "type": "string",
                    "description": "The user-friendly name of the custom field (e.g., \"Anniversary\")."
                  },
                  "type": {
                    "type": "string",
                    "description": "The type of custom field.",
                    "enum": [
                      "text",
                      "date",
                      "number",
                      "dropdown"
                    ]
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
                    "description": "Whether a date field occurs every year (e.g. birthdays, anniversaries, etc.). (Note: This is only set and returned for `date` custom fields.)",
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
                  }
                }
              },
              "examples": {
                "Request Example": {
                  "value": {
                    "label": "Birthday",
                    "name": "customBirthday",
                    "type": "date",
                    "isRecurring": true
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
                    "value": "{\n  \"id\": 2,\n  \"label\": \"Birthday\",\n  \"name\": \"customBirthday\",\n  \"type\": \"date\",\n  \"isRecurring\": true\n}"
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
                      "example": true,
                      "default": true
                    }
                  }
                }
              }
            }
          }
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
