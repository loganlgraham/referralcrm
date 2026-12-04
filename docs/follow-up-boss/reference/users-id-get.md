Source: https://docs.followupboss.com/reference/users-id-get

---
updatedAt: 2026-11-10T14:09:22.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /users/:id

Retrieve a user by id.

> 📘 Role Mapping
>
> Currently, the `role` value in the response will only map to three options: `Agent`, `Broker` and `Lender`. `Broker` is the same as an Owner in the front end of Follow Up Boss if `isOwner` is also `true`, otherwise they are just an Admin.
>
> By utilizing the `teamLeaderOf` results in the response along with the role itself, you can make other connections. For example, if a user is an `Agent` and `teamLeaderOf` contains the id of `1` in the list, that means the user is a Team Leader / ISA Role in Follow Up Boss.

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
    "/users/{id}": {
      "get": {
        "summary": "/users/:id",
        "description": "Retrieve a user by id.",
        "operationId": "users-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of a user.",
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
                    "value": "{\n  \"id\": 5,\n  \"created\": \"2013-05-05T22:55:19Z\",\n  \"updated\": \"2014-03-06T08:52:25Z\",\n  \"name\": \"Daniel Corkill\",\n  \"firstName\": \"Daniel\",\n  \"lastName\": \"Corkill\",\n  \"email\": \"dan@example.com\",\n  \"phone\": \"\",\n  \"role\": \"Broker\",\n  \"status\": \"Active\",\n  \"timezone\": \"Asia/Beirut\",\n  \"beta\": false,\n  \"isOwner\": false,\n  \"leadEmailAddress\": \"dan.corkill@followupboss.me\",\n  \"groups\": [\n    {\n      \"id\": 1,\n      \"name\": \"Buyer Leads\"\n    },\n    {\n      \"id\": 2,\n      \"name\": \"Seller Leads\"\n    }\n  ]\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 5,
                      "default": 0
                    },
                    "created": {
                      "type": "string",
                      "example": "2013-05-05T22:55:19Z"
                    },
                    "updated": {
                      "type": "string",
                      "example": "2014-03-06T08:52:25Z"
                    },
                    "name": {
                      "type": "string",
                      "example": "Daniel Corkill"
                    },
                    "firstName": {
                      "type": "string",
                      "example": "Daniel"
                    },
                    "lastName": {
                      "type": "string",
                      "example": "Corkill"
                    },
                    "email": {
                      "type": "string",
                      "example": "dan@example.com"
                    },
                    "phone": {
                      "type": "string",
                      "example": ""
                    },
                    "role": {
                      "type": "string",
                      "example": "Broker"
                    },
                    "status": {
                      "type": "string",
                      "example": "Active"
                    },
                    "timezone": {
                      "type": "string",
                      "example": "Asia/Beirut"
                    },
                    "beta": {
                      "type": "boolean",
                      "example": false,
                      "default": true
                    },
                    "isOwner": {
                      "type": "boolean",
                      "example": false,
                      "default": true
                    },
                    "leadEmailAddress": {
                      "type": "string",
                      "example": "dan.corkill@followupboss.me"
                    },
                    "groups": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "id": {
                            "type": "integer",
                            "example": 1,
                            "default": 0
                          },
                          "name": {
                            "type": "string",
                            "example": "Buyer Leads"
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
