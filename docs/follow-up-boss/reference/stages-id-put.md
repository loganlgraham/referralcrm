Source: https://docs.followupboss.com/reference/stages-id-put

---
updatedAt: 2026-11-10T14:09:43.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /stages/:id

Update a stage.

> 🚧 Protected Stages
>
> If the `isProtected` property of a stage is `true`, you can not update the name.

> 📘 Order Weights
>
> You can create a custom sort order by setting the `orderWeight` field. For example, if you have one option with an `orderWeight` of 10000 and another of 11000, you can create a new stage with an `orderWeight` of 10500 that would be placed between them.
>
> However, once the stage has been updated, the `orderWeight` for all stages will be recalculated to enforce the new ordering with gaps of 1000. In the previous example, that means the value that was at 11000 will be moved to 12000 and the new one created at 10500 becomes 11000.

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
    "/stages/{id}": {
      "put": {
        "summary": "/stages/:id",
        "description": "Update a stage.",
        "operationId": "stages-id-put",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The id of the stage to update.",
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
                  "name": {
                    "type": "string",
                    "description": "Name of the stage"
                  },
                  "orderWeight": {
                    "type": "integer",
                    "description": "Helps to set a specific sort order.",
                    "format": "int32"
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
                    "value": "{\n  \"id\": 7,\n  \"name\": \"Pending\",\n  \"orderWeight\": 7000,\n  \"isProtected\": false,\n  \"peopleCount\": 10\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 7,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "Pending"
                    },
                    "orderWeight": {
                      "type": "integer",
                      "example": 7000,
                      "default": 0
                    },
                    "isProtected": {
                      "type": "boolean",
                      "example": false,
                      "default": true
                    },
                    "peopleCount": {
                      "type": "integer",
                      "example": 10,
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
