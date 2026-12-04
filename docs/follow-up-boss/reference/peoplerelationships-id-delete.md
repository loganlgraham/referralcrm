Source: https://docs.followupboss.com/reference/peoplerelationships-id-delete

---
updatedAt: 2026-11-10T14:09:14.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /peopleRelationships/:id

Delete a relationship.

[block:callout]
{
  "type": "warning",
  "title": "Delete Access",
  "body": "To delete a relationship, you must have access to the parent person."
}
[/block]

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
    "/peopleRelationships/{id}": {
      "delete": {
        "summary": "/peopleRelationships/:id",
        "description": "Delete a relationship.",
        "operationId": "peoplerelationships-id-delete",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The relationship ID to delete.",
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
