Source: https://docs.followupboss.com/reference/textmessagetemplates-id-delete

---
updatedAt: 2026-11-10T14:09:37.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /textMessageTemplates/:id

> 🚧 Templates and Action Plans
>
> If you try to delete a text message template which is still in use by an Action Plan, you will get a `403 Forbidden` response.
>
> You can make a GET request to [/textMessageTemplates/:id](textmessagetemplates-id-get) to see which Action Plans are currently using the text message template.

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
    "/textMessageTemplates/{id}": {
      "delete": {
        "summary": "/textMessageTemplates/:id",
        "description": "",
        "operationId": "textmessagetemplates-id-delete",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of the text message template to delete.",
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
