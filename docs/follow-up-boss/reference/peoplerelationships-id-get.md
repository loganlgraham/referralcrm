Source: https://docs.followupboss.com/reference/peoplerelationships-id-get

---
updatedAt: 2026-11-10T14:09:13.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /peopleRelationships/:id

Get a specific relationship.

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
    "/peopleRelationships/{id}": {
      "get": {
        "summary": "/peopleRelationships/:id",
        "description": "Get a specific relationship.",
        "operationId": "peoplerelationships-id-get",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The ID of a given relationship.",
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
                    "value": "{\n    \"id\": 423,\n    \"created\": \"2021-02-19T14:12:36Z\",\n    \"updated\": \"2021-02-19T14:12:41Z\",\n    \"createdById\": 41,\n    \"updatedById\": 41,\n    \"personId\": 46977,\n    \"name\": \"Billy Bob\",\n    \"firstName\": \"Billy\",\n    \"lastName\": \"Bob\",\n    \"type\": \"\",\n    \"isPriority\": false,\n    \"emails\": [],\n    \"phones\": [\n        {\n            \"value\": \"5551113333\",\n            \"type\": \"mobile\",\n            \"status\": \"Valid\",\n            \"isPrimary\": 1,\n            \"normalized\": \"5551113333\"\n        }\n    ],\n    \"addresses\": [],\n    \"picture\": null,\n    \"socialData\": []\n},"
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
