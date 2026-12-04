Source: https://docs.followupboss.com/reference/ponds-get

---
updatedAt: 2026-11-10T14:10:10.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /ponds

Get a list of ponds.

> 📘 User Id Information
>
> The `userId` field lists the Pond Lead Agent.
>
> For any contacts who have been released to a pond their `assigned_user_id` will be set to the Pond Lead Agent.  See [Lead Ponds Overview](https://help.followupboss.com/hc/en-us/articles/360048829034) for more information.
>
> The `userIds` (plural) field lists all the members of the pond.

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
      "get": {
        "summary": "/ponds",
        "description": "Get a list of ponds.",
        "operationId": "ponds-get",
        "parameters": [
          {
            "name": "offset",
            "in": "query",
            "description": "Specifies the number of rows to skip before starting to return results.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 0
            }
          },
          {
            "name": "limit",
            "in": "query",
            "description": "Number of results to return. Max 100.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 10
            }
          }
        ],
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"ponds\",\n    \"offset\": 0,\n    \"limit\": 10,\n    \"total\": 2\n  },\n  \"ponds\": [\n    {\n      \"id\": 23,\n      \"name\": \"Palm Beach Pond\",\n      \"userId\": 14,\n      \"userIds\": [ 14, 23, 24 ]\n    },\n    {\n      \"id\": 79,\n      \"name\": \"Miami Pond\",\n      \"userId\": 15,\n      \"userIds\": [ 26, 23, 15 ]\n    }\n  ]\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "_metadata": {
                      "type": "object",
                      "properties": {
                        "collection": {
                          "type": "string",
                          "example": "ponds"
                        },
                        "offset": {
                          "type": "integer",
                          "example": 0,
                          "default": 0
                        },
                        "limit": {
                          "type": "integer",
                          "example": 10,
                          "default": 0
                        },
                        "total": {
                          "type": "integer",
                          "example": 2,
                          "default": 0
                        }
                      }
                    },
                    "ponds": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "id": {
                            "type": "integer",
                            "example": 23,
                            "default": 0
                          },
                          "name": {
                            "type": "string",
                            "example": "Palm Beach Pond"
                          },
                          "userId": {
                            "type": "integer",
                            "example": 14,
                            "default": 0
                          },
                          "userIds": {
                            "type": "array",
                            "items": {
                              "type": "integer",
                              "example": 14,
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
