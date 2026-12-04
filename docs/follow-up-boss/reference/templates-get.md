Source: https://docs.followupboss.com/reference/templates-get

---
updatedAt: 2026-11-10T14:09:32.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /templates

Lists all email templates.

> 📘 Merge Fields
>
> Within templates, we need a way to insert contact data. In Follow Up Boss, these are called these Merge Fields. For more information, see [Merge Fields](https://docs.followupboss.com/reference/merge-fields).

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
    "/templates": {
      "get": {
        "summary": "/templates",
        "description": "Lists all email templates.",
        "operationId": "templates-get",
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
          }
        ],
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"templates\",\n    \"offset\": 0,\n    \"limit\": 10,\n    \"total\": 5\n  },\n  \"templates\": [\n    {\n      \"id\": 6,\n      \"created\": \"2014-02-28T08:45:46Z\",\n      \"updated\": \"2014-08-12T17:24:22Z\",\n      \"createdById\": 14,\n      \"updatedById\": 14,\n      \"name\": \"I am here to help\",\n      \"isMobile\": 1,\n      \"isShared\": true,\n      \"body\": \"Hi %contact_first_name%, I am here to help, ...\",\n      \"subject\": \"%inquiry_address%\",\n      \"isEditable\": true,\n      \"isDeletable\": true,\n      \"actionPlans\": [\n        {\n            \"id\": 1,\n            \"name\": \"Buyers engagement emails\"\n        }\n      ]\n    }\n    ...\n  ]\n}"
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
