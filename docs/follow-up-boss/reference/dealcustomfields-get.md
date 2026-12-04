Source: https://docs.followupboss.com/reference/dealcustomfields-get

---
updatedAt: 2026-11-10T14:10:02.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /dealCustomFields

List all deals custom fields available in your account.

This endpoint will give you a list of all deal custom fields available in the account you're connected to.

For each custom field the values returned are:

* *label:* The label used for this custom field in the Follow Up Boss web and mobile apps
* *name:* The name of this custom field in API responses.  This is also name you should use if you wish to update a custom field on a person or send in a custom field with a new lead.
* *type:* Currently we support four types of custom fields (`text`, `date`, `number`, `dropdown`).
* \*choices:" If the field is a dropdown, then this list of choices are the only valid values for the custom field.
* *order\_weight:* The value used during sorting to order the fields in the user interface.
* *hide\_if\_empty:* Determines whether the field is hidden when empty.
* *read\_only*: Determines whether the field is read only.

> 📘 How to send in Deals Custom Field data
>
> When sending deals custom field data via POST to [/v1/dealCustomFields](dealcustomfields-post) or PUT to  [/v1/dealCustomFields/:id](dealcustomfields-id-put) make sure to use the `name` field returned here.  So for example to send a value for "Close Price", use the field name `customClosePrice` in the request body.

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
    "/dealCustomFields": {
      "get": {
        "summary": "/dealCustomFields",
        "description": "List all deals custom fields available in your account.",
        "operationId": "dealcustomfields-get",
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
            "description": "Specifies the number of rows to skip, before starting to return results.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 0
            }
          },
          {
            "name": "label",
            "in": "query",
            "description": "Find custom field by label.",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "sort",
            "in": "query",
            "description": "Sorts results based on the provided field name. Prepending the field with a minus sign (-) sorts the results in descending order.",
            "schema": {
              "type": "string",
              "enum": [
                "id",
                "name",
                "orderWeight"
              ],
              "default": "id (desc)"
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
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"dealCustomfields\",\n    \"offset\": 0,\n    \"limit\": 10,\n    \"total\": \"4\"\n  },\n  \"dealCustomfields\": [\n    {\n      \"id\": 2,\n      \"label\": \"Birthday\",\n      \"name\": \"customBirthday\",\n      \"type\": \"date\",\n      \"orderWeight\": 1,\n      \"hideIfEmpty\": true,\n      \"readOnly\": false\n    },\n    {\n      \"id\": 4,\n      \"label\": \"Facebook\",\n      \"name\": \"customFacebook\",\n      \"type\": \"text\",\n      \"orderWeight\": 2,\n      \"hideIfEmpty\": true,\n      \"readOnly\": false\n    },\n    {\n      \"id\": 6,\n      \"label\": \"Looking for\",\n      \"name\": \"customLookingFor\",\n      \"type\": \"dropdown\",\n      \"choices\": [\n          \"Apartment\",\n          \"Townhouse\",\n          \"Detached House\"\n      ],\n      \"orderWeight\": 3,\n      \"hideIfEmpty\": false,\n      \"readOnly\": false\n    },\n    {\n      \"id\": 7,\n      \"label\": \"Close price\",\n      \"name\": \"customClosePrice\",\n      \"type\": \"number\",\n      \"orderWeight\": 4,\n      \"hideIfEmpty\": true,\n      \"readOnly\": false\n    }\n  ]\n}"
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
                          "example": "dealCustomfields"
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
                          "type": "string",
                          "example": "4"
                        }
                      }
                    },
                    "dealCustomfields": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "id": {
                            "type": "integer",
                            "example": 2,
                            "default": 0
                          },
                          "label": {
                            "type": "string",
                            "example": "Birthday"
                          },
                          "name": {
                            "type": "string",
                            "example": "customBirthday"
                          },
                          "type": {
                            "type": "string",
                            "example": "date"
                          },
                          "orderWeight": {
                            "type": "integer",
                            "example": 1,
                            "default": 0
                          },
                          "hideIfEmpty": {
                            "type": "boolean",
                            "example": true,
                            "default": true
                          },
                          "readOnly": {
                            "type": "boolean",
                            "example": false,
                            "default": true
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
