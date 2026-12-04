Source: https://docs.followupboss.com/reference/ponds-id-put

---
updatedAt: 2026-11-10T14:10:11.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /ponds/:id

Update a pond by id.

> 🚧 Updating Pond Members
>
> You should always send the complete list of User ids in the `userIds` field if the field is present in your request.  To remove a user from the pond, first make a GET request to [/ponds/:id](ponds-id-get) to get the current members, remove any ids you wish to remove from the pond, add any ids of user you wish to add to the pond, and then send the full list of user ids back with a PUT request to this endpoint.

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
    "/ponds/{id}": {
      "put": {
        "summary": "/ponds/:id",
        "description": "Update a pond by id.",
        "operationId": "ponds-id-put",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The pond id.",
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
                    "description": "Set this value to change the name of the Pond"
                  },
                  "userId": {
                    "type": "string",
                    "description": "Set this value to change the Pond Lead Agent"
                  },
                  "userIds": {
                    "type": "string",
                    "description": "Set this value to add or remove members from the pond"
                  }
                }
              },
              "examples": {
                "Request Example": {
                  "value": {
                    "name": "Orlando Pond",
                    "userId": 281,
                    "userIds": [
                      281,
                      301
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
                    "value": "{\n  \"id\": 83,\n  \"name\": \"Orlando Pond\",\n  \"userId\": 281,\n  \"userIds\": [ 281, 301 ]\n}"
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
                      "example": 281,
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
