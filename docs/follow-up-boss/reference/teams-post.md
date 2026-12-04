Source: https://docs.followupboss.com/reference/teams-post

---
updatedAt: 2026-11-10T14:10:08.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /teams

Create a new team.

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
    "/teams": {
      "post": {
        "summary": "/teams",
        "description": "Create a new team.",
        "operationId": "teams-post",
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "required": [
                  "name",
                  "userIds"
                ],
                "properties": {
                  "name": {
                    "type": "string",
                    "description": "The name of the team."
                  },
                  "userIds": {
                    "type": "array",
                    "description": "An array of user IDs that will be member of this team.",
                    "items": {
                      "type": "integer",
                      "format": "int32"
                    }
                  },
                  "leaderIds": {
                    "type": "array",
                    "description": "The complete list of team leaders.",
                    "items": {
                      "type": "integer",
                      "format": "int32"
                    }
                  }
                }
              },
              "examples": {
                "Request Example": {
                  "value": {
                    "name": "Miami Team",
                    "userIds": [
                      281,
                      301,
                      18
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
                    "value": "{\n  \"id\": 24,\n  \"name\": \"Miami Team\",\n  \"userIds\": [\n    18,\n    281,\n    301\n  ],\n  \"leaderIds\": []\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 24,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "Miami Team"
                    },
                    "userIds": {
                      "type": "array",
                      "items": {
                        "type": "integer",
                        "example": 18,
                        "default": 0
                      }
                    },
                    "leaderIds": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {}
                      }
                    }
                  }
                }
              }
            }
          },
          "403": {
            "description": "403",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\"errorMessage\":\"You do not have access to teams.\"}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "You do not have access to teams."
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
