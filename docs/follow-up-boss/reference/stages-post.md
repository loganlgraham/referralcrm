Source: https://docs.followupboss.com/reference/stages-post

---
updatedAt: 2026-11-10T14:09:43.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /stages

Create a new stage.

> 📘 Order Weights
>
> You can create a custom sort order by setting the `orderWeight` field. For example, if you have one option with an `orderWeight` of 10000 and another of 11000, you can create a new stage with an `orderWeight` of 10500 that would be placed between them.
>
> However, once the stage has been created, the `orderWeight` for all stages will be recalculated to enforce the new ordering with gaps of 1000. In the previous example, that means the value that was at 11000 will be moved to 12000 and the new one created at 10500 becomes 11000.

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
    "/stages": {
      "post": {
        "summary": "/stages",
        "description": "Create a new stage.",
        "operationId": "stages-post",
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "required": [
                  "name"
                ],
                "properties": {
                  "name": {
                    "type": "string",
                    "description": "Name of the stage."
                  },
                  "orderWeight": {
                    "type": "integer",
                    "description": "Set this value to enforce a specific sort order.",
                    "default": 1000,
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
