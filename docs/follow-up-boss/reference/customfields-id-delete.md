Source: https://docs.followupboss.com/reference/customfields-id-delete

---
updatedAt: 2026-11-10T14:09:42.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /customFields/:id

Delete a custom field.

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
    "/customFields/{id}": {
      "delete": {
        "summary": "/customFields/:id",
        "description": "Delete a custom field.",
        "operationId": "customfields-id-delete",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of the custom field.",
            "schema": {
              "type": "string"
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
