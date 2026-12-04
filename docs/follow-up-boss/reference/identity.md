Source: https://docs.followupboss.com/reference/identity

---
updatedAt: 2026-11-10T14:09:14.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /identity

Get identity and authentication information.

This endpoint uses the provided API key to provide basic identifying information about the authenticated user and the parent account.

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
    "/identity": {
      "get": {
        "summary": "/identity",
        "description": "Get identity and authentication information.",
        "operationId": "identity",
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n    \"account\": {\n        \"id\": 1234567,\n        \"domain\": \"example\",\n        \"owner\": {\n            \"name\": \"John Doe\",\n            \"email\": \"j.doe@example.com\"\n        }\n    },\n    \"user\": {\n        \"id\": 2,\n        \"name\": \"Louis Tully\",\n        \"email\": \"louis@example.com\"\n    }\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "account": {
                      "type": "object",
                      "properties": {
                        "id": {
                          "type": "integer",
                          "example": 1234567,
                          "default": 0
                        },
                        "domain": {
                          "type": "string",
                          "example": "example"
                        },
                        "owner": {
                          "type": "object",
                          "properties": {
                            "name": {
                              "type": "string",
                              "example": "John Doe"
                            },
                            "email": {
                              "type": "string",
                              "example": "j.doe@example.com"
                            }
                          }
                        }
                      }
                    },
                    "user": {
                      "type": "object",
                      "properties": {
                        "id": {
                          "type": "integer",
                          "example": 2,
                          "default": 0
                        },
                        "name": {
                          "type": "string",
                          "example": "Louis Tully"
                        },
                        "email": {
                          "type": "string",
                          "example": "louis@example.com"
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
