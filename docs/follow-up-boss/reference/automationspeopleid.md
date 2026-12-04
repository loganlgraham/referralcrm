Source: https://docs.followupboss.com/reference/automationspeopleid

---
updatedAt: 2026-11-10T14:09:32.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /automationsPeople/:id

Pause or unpause an Automation for a Person.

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
      "put": {
        "summary": "/automationsPeople/:id",
        "description": "Pause or unpause an Automation for a Person.",
        "operationId": "automationspeopleid",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "ID of the Automation-Person pairing (i.e. as returned by GET /automationsPeople or POST /automationsPeople)",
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
                  "status": {
                    "type": "string",
                    "description": "Automation Status, i.e. \"Paused\" to pause the Automation or \"Running\" to unpause it",
                    "enum": [
                      "\"Running\"",
                      "\"Paused\""
                    ]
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
          "400": {
            "description": "400",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\"errorMessage\":\"Invalid value for 'status' field\"}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "Invalid value for 'status' field"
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
