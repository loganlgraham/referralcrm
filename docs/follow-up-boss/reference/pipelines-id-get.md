Source: https://docs.followupboss.com/reference/pipelines-id-get

---
updatedAt: 2026-11-10T14:09:57.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /pipelines/:id

Retrieve a pipeline by id.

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
    "/pipelines/{id}": {
      "get": {
        "summary": "/pipelines/:id",
        "description": "Retrieve a pipeline by id.",
        "operationId": "pipelines-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The id of the pipeline.",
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
                    "value": "{\n  \"id\": 1,\n  \"name\": \"Contact Pipeline\",\n  \"description\": \"A pipeline for contacts\",\n  \"orderWeight\": 1000,\n  \"stages\": [\n    {\n      \"id\": 1,\n      \"name\": \"Contact\",\n      \"description\": \"\",\n      \"orderWeight\": 3000,\n      \"color\": \"#FFFFFF\"\n    },\n    {\n      \"id\": 2,\n      \"name\": \"Lead\",\n      \"description\": \"\",\n      \"orderWeight\": 4000,\n      \"color\": \"\"\n    }\n  ]\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "name": {
                      "type": "string",
                      "example": "Contact Pipeline"
                    },
                    "description": {
                      "type": "string",
                      "example": "A pipeline for contacts"
                    },
                    "orderWeight": {
                      "type": "integer",
                      "example": 1000,
                      "default": 0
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
                          "description": {
                            "type": "string",
                            "example": ""
                          },
                          "orderWeight": {
                            "type": "integer",
                            "example": 3000,
                            "default": 0
                          },
                          "color": {
                            "type": "string",
                            "example": "#FFFFFF"
                          }
                        }
                      }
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
