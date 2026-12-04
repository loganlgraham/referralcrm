Source: https://docs.followupboss.com/reference/dealcustomfields-id-delete

---
updatedAt: 2026-11-10T14:10:04.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /dealCustomFields/:id

Delete a deals custom field.

> 🚧 Require owner permissions
>
> Only the owner has access to delete deals custom fields.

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
    "/dealCustomFields/{id}": {
      "delete": {
        "summary": "/dealCustomFields/:id",
        "description": "Delete a deals custom field.",
        "operationId": "dealcustomfields-id-delete",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The id of the deals custom field.",
            "schema": {
              "type": "integer",
              "format": "int32"
            },
            "required": true
          }
        ],
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": ""
                  }
                }
              }
            }
          },
          "400": {
            "description": "400",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {}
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
