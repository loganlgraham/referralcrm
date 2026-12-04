Source: https://docs.followupboss.com/reference/customfields-id-get

---
updatedAt: 2026-11-10T14:09:41.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /customFields/:id

Get a custom field by id.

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
      "get": {
        "summary": "/customFields/:id",
        "description": "Get a custom field by id.",
        "operationId": "customfields-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of a custom field.",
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
                    "value": "{\n    \"id\": 6,\n    \"label\": \"Looking for\",\n    \"name\": \"customLookingFor\",\n    \"type\": \"dropdown\",\n    \"choices\": [\n        \"Apartment\",\n        \"Townhouse\",\n        \"Detached House\"\n    ]\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 6,
                      "default": 0
                    },
                    "label": {
                      "type": "string",
                      "example": "Looking for"
                    },
                    "name": {
                      "type": "string",
                      "example": "customLookingFor"
                    },
                    "type": {
                      "type": "string",
                      "example": "dropdown"
                    },
                    "choices": {
                      "type": "array",
                      "items": {
                        "type": "string",
                        "example": "Apartment"
                      }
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
