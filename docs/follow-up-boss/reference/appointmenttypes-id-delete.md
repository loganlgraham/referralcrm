Source: https://docs.followupboss.com/reference/appointmenttypes-id-delete

---
updatedAt: 2026-11-10T14:09:51.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /appointmentTypes/:id

Delete an appointment type.

> 🚧 Restricted Access
>
> Deleting an appointment type is restricted to the account owner.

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
      "delete": {
        "summary": "/appointmentTypes/:id",
        "description": "Delete an appointment type.",
        "operationId": "appointmenttypes-id-delete",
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
          },
          {
            "name": "assignTypeId",
            "in": "query",
            "description": "The typeId to reassign existing appointments.",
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
                    "value": "{\n  \"errorMessage\": \"Missing 'assignTypeId' field.\"\n}"
                  },
                  "Bad Request (Invalid assignTypeId)": {
                    "value": "{\n  \"errorMessage\": \"No type found for given 'assignTypeId' field.\"\n}"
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
                          "example": "Missing 'assignTypeId' field."
                        }
                      }
                    },
                    {
                      "title": "Bad Request (Invalid assignTypeId)",
                      "type": "object",
                      "properties": {
                        "errorMessage": {
                          "type": "string",
                          "example": "No type found for given 'assignTypeId' field."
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
                    "value": "{\n  \"errorMessage\": \"You do not have access to delete appointment types.\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "You do not have access to delete appointment types."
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
