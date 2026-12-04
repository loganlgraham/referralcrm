Source: https://docs.followupboss.com/reference/appointmenttypes-id-get

---
updatedAt: 2026-11-10T14:09:50.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /appointmentTypes/:id

Retrieve an appointment type by ID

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
    "/appointmentTypes/{id}": {
      "get": {
        "summary": "/appointmentTypes/:id",
        "description": "Retrieve an appointment type by ID",
        "operationId": "appointmenttypes-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The id of the appointment type.",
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
                  "OK": {
                    "value": "{\n  \"id\": 3,\n  \"name\": \"Test Type\",\n  \"orderWeight\": 1000\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 3,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "Test Type"
                    },
                    "orderWeight": {
                      "type": "integer",
                      "example": 1000,
                      "default": 0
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
                  "Bad Request (Invalid Fields)": {
                    "value": "{\n    \"errorMessage\": \"Invalid field(s) in the fields parameter: [list of invalid fields]\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "Invalid field(s) in the fields parameter: [list of invalid fields]"
                    }
                  }
                }
              }
            }
          },
          "404": {
            "description": "404",
            "content": {
              "application/json": {
                "examples": {
                  "Not Found": {
                    "value": "{\n  \"errorMessage\": \"Requested resource was not found.\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "Requested resource was not found."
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
