Source: https://docs.followupboss.com/reference/smartlists-get

---
updatedAt: 2026-11-10T14:09:23.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /smartLists

Get a list of Smart Lists.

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
    "/smartLists": {
      "get": {
        "summary": "/smartLists",
        "description": "Get a list of Smart Lists.",
        "operationId": "smartlists-get",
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
            "name": "fub2",
            "in": "query",
            "description": "By default this endpoint only returns Smart Lists created in the classic version of our UI. To return Smart Lists created in our current version, use this parameter.",
            "schema": {
              "type": "boolean",
              "default": false
            }
          },
          {
            "name": "all",
            "in": "query",
            "description": "Use this parameter to show all smart lists, whether from FUB Classic or FUB.",
            "schema": {
              "type": "boolean",
              "default": false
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
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"smartlists\",\n    \"offset\": 0,\n    \"limit\": 100,\n    \"total\": 3\n  },\n  \"smartlists\": [\n        {\n            \"id\": 14,\n            \"name\": \"Stay In Touch\",\n            \"isFub2\": false,\n            \"description\": null,\n            \"defaultSmartListId\": null\n        },\n        {\n            \"id\": 13,\n            \"name\": \"Email Activity\",\n            \"isFub2\": false,\n            \"description\": null,\n            \"defaultSmartListId\": null\n        },\n        {\n            \"id\": 12,\n            \"name\": \"IDX Activity\",\n            \"isFub2\": false,\n            \"description\": null,\n            \"defaultSmartListId\": null\n        }\n  ]\n}"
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
                          "example": "smartlists"
                        },
                        "offset": {
                          "type": "integer",
                          "example": 0,
                          "default": 0
                        },
                        "limit": {
                          "type": "integer",
                          "example": 100,
                          "default": 0
                        },
                        "total": {
                          "type": "integer",
                          "example": 3,
                          "default": 0
                        }
                      }
                    },
                    "smartlists": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "id": {
                            "type": "integer",
                            "example": 14,
                            "default": 0
                          },
                          "name": {
                            "type": "string",
                            "example": "Stay In Touch"
                          },
                          "isFub2": {
                            "type": "boolean",
                            "example": false,
                            "default": true
                          },
                          "description": {},
                          "defaultSmartListId": {}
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
