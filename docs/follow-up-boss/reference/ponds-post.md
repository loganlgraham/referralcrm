Source: https://docs.followupboss.com/reference/ponds-post

---
updatedAt: 2026-11-10T14:10:10.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /ponds

Create a pond.

> 📘 User Id Information
>
> The `userId` field sets the Pond Lead Agent.
>
> For any contacts who have been released to a pond their `assigned_user_id` will be set to the Pond Lead Agent.  See [Lead Ponds Overview](https://help.followupboss.com/hc/en-us/articles/360048829034) for more information.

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
    "/ponds": {
      "post": {
        "summary": "/ponds",
        "description": "Create a pond.",
        "operationId": "ponds-post",
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "required": [
                  "name",
                  "userId",
                  "userIds"
                ],
                "properties": {
                  "name": {
                    "type": "string",
                    "description": "The name of the pond you want to create"
                  },
                  "userId": {
                    "type": "integer",
                    "description": "The Pond Lead Agent",
                    "format": "int32"
                  },
                  "userIds": {
                    "type": "array",
                    "description": "IDs of all users to add as members of the pond",
                    "items": {
                      "type": "integer",
                      "format": "int32"
                    }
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
                    "value": "{\n  \"id\": 83,\n  \"name\": \"Orlando Pond\",\n  \"userId\": 327,\n  \"userIds\": [ 281, 301, 327 ]\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 83,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "Orlando Pond"
                    },
                    "userId": {
                      "type": "integer",
                      "example": 327,
                      "default": 0
                    },
                    "userIds": {
                      "type": "array",
                      "items": {
                        "type": "integer",
                        "example": 281,
                        "default": 0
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
