Source: https://docs.followupboss.com/reference/dealcustomfields-id-get

---
updatedAt: 2026-11-10T14:10:03.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /dealCustomFields/:id

Get a deals custom field by ID.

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
      "get": {
        "summary": "/dealCustomFields/:id",
        "description": "Get a deals custom field by ID.",
        "operationId": "dealcustomfields-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The id of a deals custom field.",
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
                    "value": "{\n    \"id\": 6,\n    \"label\": \"Looking for\",\n    \"name\": \"customLookingFor\",\n    \"type\": \"dropdown\",\n    \"choices\": [\n        \"Apartment\",\n        \"Townhouse\",\n        \"Detached House\"\n    ],\n    \"orderWeight\": 1,\n    \"hideIfEmpty\": true,\n    \"readOnly\": false\n}"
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
                    },
                    "orderWeight": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "hideIfEmpty": {
                      "type": "boolean",
                      "example": true,
                      "default": true
                    },
                    "readOnly": {
                      "type": "boolean",
                      "example": false,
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
