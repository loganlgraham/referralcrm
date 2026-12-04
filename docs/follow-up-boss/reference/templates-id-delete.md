Source: https://docs.followupboss.com/reference/templates-id-delete

---
updatedAt: 2026-11-10T14:09:35.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /templates/:id

Delete an email template.

> 🚧 Templates and Action Plans
>
> If you try to delete a template which is still in use by an Action Plan, you will get a `403 Forbidden` response.
>
> You can make a GET request to [/templates/:id](templates-id-get) to see which Action Plans are currently using the template.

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
    "/templates/{id}": {
      "delete": {
        "summary": "/templates/:id",
        "description": "Delete an email template.",
        "operationId": "templates-id-delete",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of the template to delete.",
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
                    "value": "{}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {}
                }
              }
            }
          },
          "403": {
            "description": "403",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\"errorMessage\":\"This template cannot be deleted.\"}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "This template cannot be deleted."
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
