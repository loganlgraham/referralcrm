Source: https://docs.followupboss.com/reference/appointmentoutcomes-id-delete

---
updatedAt: 2026-11-10T14:09:53.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /appointmentOutcomes/:id

Delete an appointment outcome.

> 🚧 Restricted Access
>
> Deleting an appointment outcome is restricted to the account owner.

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
    "/appointmentOutcomes/{id}": {
      "delete": {
        "summary": "/appointmentOutcomes/:id",
        "description": "Delete an appointment outcome.",
        "operationId": "appointmentoutcomes-id-delete",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "ID of the appointment outcome.",
            "schema": {
              "type": "integer",
              "format": "int32"
            },
            "required": true
          },
          {
            "name": "assignOutcomeId",
            "in": "query",
            "description": "The outcomeId to reassign existing appointments",
            "required": true,
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "OK": {
                    "value": "[]"
                  }
                },
                "schema": {
                  "type": "array",
                  "items": {
                    "type": "object",
                    "properties": {}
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
                  "Bad Request (Missing Fields)": {
                    "value": "{\n  \"errorMessage\": \"Missing 'assignOutcomeId' field.\"\n}"
                  },
                  "Bad Request (Invalid assignOutcomeId)": {
                    "value": "{\n  \"errorMessage\": \"No type found for given 'assignOutcomeId' field.\"\n}"
                  }
                },
                "schema": {
                  "oneOf": [
                    {
                      "title": "Bad Request (Missing Fields)",
                      "type": "object",
                      "properties": {
                        "errorMessage": {
                          "type": "string",
                          "example": "Missing 'assignOutcomeId' field."
                        }
                      }
                    },
                    {
                      "title": "Bad Request (Invalid assignOutcomeId)",
                      "type": "object",
                      "properties": {
                        "errorMessage": {
                          "type": "string",
                          "example": "No type found for given 'assignOutcomeId' field."
                        }
                      }
                    }
                  ]
                }
              }
            }
          },
          "403": {
            "description": "403",
            "content": {
              "application/json": {
                "examples": {
                  "Forbidden": {
                    "value": "{\n  \"errorMessage\": \"You do not have access to delete appointment outcomes.\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "You do not have access to delete appointment outcomes."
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
