Source: https://docs.followupboss.com/reference/timeframes-get

---
updatedAt: 2026-11-10T14:10:22.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /timeframes

Get a list of timeframes.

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
    "/timeframes": {
      "get": {
        "summary": "/timeframes",
        "description": "Get a list of timeframes.",
        "operationId": "timeframes-get",
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n    \"_metadata\": {\n        \"collection\": \"timeframes\",\n        \"offset\": 0,\n        \"limit\": 10,\n        \"total\": 0,\n        \"next\": null,\n        \"nextLink\": null\n    },\n    \"timeframes\": [\n        {\n            \"id\": 1,\n            \"timeframe\": \"0-3 Months\"\n        },\n        {\n            \"id\": 2,\n            \"timeframe\": \"3-6 Months\"\n        },\n        {\n            \"id\": 3,\n            \"timeframe\": \"6-12 Months\"\n        },\n        {\n            \"id\": 4,\n            \"timeframe\": \"12+ Months\"\n        },\n        {\n            \"id\": 5,\n            \"timeframe\": \"No Plans\"\n        }\n    ]\n}"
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
                          "example": "timeframes"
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
                          "example": 0,
                          "default": 0
                        },
                        "next": {},
                        "nextLink": {}
                      }
                    },
                    "timeframes": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "id": {
                            "type": "integer",
                            "example": 1,
                            "default": 0
                          },
                          "timeframe": {
                            "type": "string",
                            "example": "0-3 Months"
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
