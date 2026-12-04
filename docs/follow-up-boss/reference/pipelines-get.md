Source: https://docs.followupboss.com/reference/pipelines-get

---
updatedAt: 2026-11-10T14:09:56.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /pipelines

Search for pipelines.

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
    "/pipelines": {
      "get": {
        "summary": "/pipelines",
        "description": "Search for pipelines.",
        "operationId": "pipelines-get",
        "parameters": [
          {
            "name": "name",
            "in": "query",
            "description": "The pipeline name to lookup. (Must be an exact match.)",
            "schema": {
              "type": "string"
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
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"pipelines\",\n    \"offset\": 0,\n    \"limit\": 10,\n    \"total\": 1\n  },\n  \"pipelines\": [\n    {\n      \"id\": 1,\n      \"name\": \"My Pipeline\",\n      \"description\": \"A very cool pipeline\",\n      \"orderWeight\": 1000,\n      \"stages\": [\n        {\n          \"id\": 10,\n          \"name\": \"Prospect\",\n          \"description\": \"Prospective deals\",\n          \"orderWeight\": 1000\n        },\n        {\n          \"id\": 11,\n          \"name\": \"In Progress\",\n          \"description\": \"Deals in progress\",\n          \"orderWeight\": 2000\n        }\n      ]\n    }\n  ]\n}"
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
                          "example": "pipelines"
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
                          "example": 1,
                          "default": 0
                        }
                      }
                    },
                    "pipelines": {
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
                            "example": "My Pipeline"
                          },
                          "description": {
                            "type": "string",
                            "example": "A very cool pipeline"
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
                                  "example": 10,
                                  "default": 0
                                },
                                "name": {
                                  "type": "string",
                                  "example": "Prospect"
                                },
                                "description": {
                                  "type": "string",
                                  "example": "Prospective deals"
                                },
                                "orderWeight": {
                                  "type": "integer",
                                  "example": 1000,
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
