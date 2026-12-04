Source: https://docs.followupboss.com/reference/deals-get

---
updatedAt: 2026-11-10T14:09:58.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /deals

Search for deals.

> 🚧 Deals Custom Fields
>
> Note that any [Deals Custom Fields](dealcustomfields-get) that have been created will also be returned using the `name` property and associated value (text, date, integer, or dropdown selection) of the deals custom field in the response. This is denoted sample response as the `customField` properties.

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
    "/deals": {
      "get": {
        "summary": "/deals",
        "description": "Search for deals.",
        "operationId": "deals-get",
        "parameters": [
          {
            "name": "pipelineId",
            "in": "query",
            "description": "Return deals for a specific pipeline only.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "userId",
            "in": "query",
            "description": "Return a list of deals for a specific user.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "personId",
            "in": "query",
            "description": "Return a list of deals for a specific person.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "includeDeleted",
            "in": "query",
            "description": "Set to `1` to include deals with a status of `Deleted` in the results.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "includeArchived",
            "in": "query",
            "description": "Set to `1` to include deals with a status of `Archived` in the results.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "status",
            "in": "query",
            "description": "Only return deals with a status of `Active`, `Archived`, or `Deleted`.",
            "schema": {
              "type": "string",
              "enum": [
                "Active",
                "Archived",
                "Deleted"
              ]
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
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"deals\",\n    \"offset\": 0,\n    \"limit\": 10,\n    \"total\": 1,\n    \"totalByStageId\": {\n      \"5\": 1\n    }\n  },\n  \"deals\": [\n    {\n      \"pipelineId\": 100,\n      \"stageId\": 5,\n      \"enteredStageAt\": \"2017-04-14T18:31:20Z\",\n      \"id\": 2146,\n      \"name\": \"adding deal\",\n      \"type\": 0,\n      \"status\": \"Active\",\n      \"price\": 216000,\n      \"createdAt\": \"2017-04-14T18:31:19Z\",\n      \"orderWeight\": 6000,\n      \"description\": \"A deal for an example\",\n      \"projectedCloseDate\": null,\n      \"people\": [\n        {\n          \"id\": 10,\n          \"name\": \"Yolanda Smith\",\n          \"avatar\": \"\"\n        }\n      ],\n      \"users\": [\n        {\n          \"id\": 1,\n          \"name\": \"John Smith\"\n        }\n      ],\n      \"customField1\": \"A sample custom field.\",\n      \"customField2\": \"2021-04-01T18:48:19Z\",\n      \"customField3\": 3,\n      \"customField4\": \"A sample dropdown selection.\",\n      \"agentCommission\": 50,\n  \t\t\"teamCommission\": 50\n    },\n  ]\n}"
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
