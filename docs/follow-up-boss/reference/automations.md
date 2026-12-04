Source: https://docs.followupboss.com/reference/automations

---
updatedAt: 2026-11-10T14:09:27.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /automations

Get a list of Automations

> 📘 This API endpoint is for customers with Automations 2.0 only

> 🚧 Restricted Access
>
> Automations 2.0 routes are restricted to registered systems only.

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
    "/automations": {
      "get": {
        "summary": "/automations",
        "description": "Get a list of Automations",
        "operationId": "automations",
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
            "name": "status",
            "in": "query",
            "description": "Search for Automations with one of the following statuses: `Active`, `Disabled`, or `Deleted`.",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "enabledOnly",
            "in": "query",
            "description": "Return only automations that are enabled",
            "schema": {
              "type": "boolean",
              "default": false
            }
          },
          {
            "name": "manualOnly",
            "in": "query",
            "description": "Return automations that contain a manual trigger",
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
                    "value": "{}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {}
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
