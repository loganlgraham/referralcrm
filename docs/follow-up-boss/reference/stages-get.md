Source: https://docs.followupboss.com/reference/stages-get

---
updatedAt: 2026-11-10T14:09:42.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /stages

Retrieve a list of stages.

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
      "get": {
        "summary": "/stages",
        "description": "Retrieve a list of stages.",
        "operationId": "stages-get",
        "parameters": [
          {
            "name": "limit",
            "in": "query",
            "description": "Number of results to return. Max 100.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 10
            }
          },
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
            "name": "sort",
            "in": "query",
            "description": "Sorts the stages by `orderWeight`, `id` or `name`.",
            "schema": {
              "type": "string",
              "default": "orderWeight"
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
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"stages\",\n    \"offset\": 0,\n    \"limit\": 20,\n    \"total\": 8\n  },\n  \"stages\": [\n    {\n      \"id\": 1,\n      \"name\": \"Contact\",\n      \"orderWeight\": 1000,\n      \"isProtected\": false,\n      \"peopleCount\": 16\n    },\n    {\n      \"id\": 5,\n      \"name\": \"Buyer\",\n      \"orderWeight\": 2000,\n      \"isProtected\": false,\n      \"peopleCount\": 40\n    },\n    {\n      \"id\": 2,\n      \"name\": \"Lead\",\n      \"orderWeight\": 3000,\n      \"isProtected\": true,\n      \"peopleCount\": 12077\n    },\n    {\n      \"id\": 4,\n      \"name\": \"Nurture\",\n      \"orderWeight\": 4000,\n      \"isProtected\": false,\n      \"peopleCount\": 66\n    },\n    {\n      \"id\": 8,\n      \"name\": \"Closed\",\n      \"orderWeight\": 5000,\n      \"isProtected\": true,\n      \"peopleCount\": 15\n    },\n    {\n      \"id\": 9,\n      \"name\": \"Past Client\",\n      \"orderWeight\": 6000,\n      \"isProtected\": false,\n      \"peopleCount\": 98\n    },\n    {\n      \"id\": 10,\n      \"name\": \"Sphere\",\n      \"orderWeight\": 7000,\n      \"isProtected\": false,\n      \"peopleCount\": 17\n    },\n    {\n      \"id\": 11,\n      \"name\": \"Trash\",\n      \"orderWeight\": 8000,\n      \"isProtected\": true,\n      \"peopleCount\": 892\n    }\n  ]\n}"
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
                          "example": "stages"
                        },
                        "offset": {
                          "type": "integer",
                          "example": 0,
                          "default": 0
                        },
                        "limit": {
                          "type": "integer",
                          "example": 20,
                          "default": 0
                        },
                        "total": {
                          "type": "integer",
                          "example": 8,
                          "default": 0
                        }
                      }
                    },
                    "stages": {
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
                            "example": "Contact"
                          },
                          "orderWeight": {
                            "type": "integer",
                            "example": 1000,
                            "default": 0
                          },
                          "isProtected": {
                            "type": "boolean",
                            "example": false,
                            "default": true
                          },
                          "peopleCount": {
                            "type": "integer",
                            "example": 16,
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
  },
  "x-readme": {
    "headers": [],
    "explorer-enabled": true,
    "proxy-enabled": true
  },
  "x-readme-fauxas": true
}
```
