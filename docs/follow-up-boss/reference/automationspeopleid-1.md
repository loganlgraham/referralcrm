Source: https://docs.followupboss.com/reference/automationspeopleid-1

---
updatedAt: 2026-11-10T14:09:31.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /automationsPeople/:id

Retrieve an Automation-Person pairing.

> 📘 This API endpoint is for customers with Automations 2.0 only

> 🚧 Restricted Access
>
> Automations 2.0 routes are restricted to registered systems only.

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
    "/automationsPeople/{id}": {
      "get": {
        "summary": "/automationsPeople/:id",
        "description": "Retrieve an Automation-Person pairing.",
        "operationId": "automationspeopleid-1",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "ID of the Automation-Person pairing",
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
                    "value": "{\n    \"id\": 2,\n    \"created\": \"2023-08-09T21:36:05Z\",\n    \"updated\": \"2023-08-09T21:36:05Z\",\n    \"createdById\": -1,\n    \"updatedById\": -1,\n    \"createdBy\": \"Follow Up Boss\",\n    \"updatedBy\": \"Follow Up Boss\",\n    \"personId\": 2,\n    \"automationId\": 1,\n    \"status\": \"Completed\",\n    \"automationName\": \"Test Automation\"\n}"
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
                    "created": {
                      "type": "string",
                      "example": "2023-08-09T21:36:05Z"
                    },
                    "updated": {
                      "type": "string",
                      "example": "2023-08-09T21:36:05Z"
                    },
                    "createdById": {
                      "type": "integer",
                      "example": -1,
                      "default": 0
                    },
                    "updatedById": {
                      "type": "integer",
                      "example": -1,
                      "default": 0
                    },
                    "createdBy": {
                      "type": "string",
                      "example": "Follow Up Boss"
                    },
                    "updatedBy": {
                      "type": "string",
                      "example": "Follow Up Boss"
                    },
                    "personId": {
                      "type": "integer",
                      "example": 2,
                      "default": 0
                    },
                    "automationId": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "status": {
                      "type": "string",
                      "example": "Completed"
                    },
                    "automationName": {
                      "type": "string",
                      "example": "Test Automation"
                    }
                  }
                }
              }
            }
          },
          "404": {
            "description": "404",
            "content": {
              "text/plain": {
                "examples": {
                  "Result": {
                    "value": ""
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
